import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { catalogMetrics, resolveCache, resolveMetrics } from "@/lib/db/schema";

/** Keep resolve hits warm longer so repeat watches skip bridge round-trips. */
const RESOLVE_TTL_MS = 5 * 60_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_IP = 80;
const METRICS_KEEP_MS = 24 * 60 * 60 * 1000;

/** In-memory rate bucket (per process). */
const ipHits = new Map<string, number[]>();

export function clientIpFromRequest(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkResolveRateLimit(ip: string): boolean {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_PER_IP) {
    ipHits.set(ip, prev);
    return false;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  return true;
}

export function resolveCacheKey(params: Record<string, string | number | undefined | null>) {
  const normalized = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k] ?? ""}`)
    .join("&");
  return createHash("sha256").update(normalized).digest("hex").slice(0, 40);
}

export function getResolveCached(cacheKey: string): { body: string; status: number } | null {
  const db = getDb();
  const now = new Date();
  const row = db
    .select()
    .from(resolveCache)
    .where(and(eq(resolveCache.cacheKey, cacheKey), gt(resolveCache.expiresAt, now)))
    .get();
  return row ? { body: row.body, status: row.status } : null;
}

export function setResolveCached(cacheKey: string, body: string, status = 200) {
  const db = getDb();
  const expiresAt = new Date(Date.now() + RESOLVE_TTL_MS);
  const existing = db
    .select()
    .from(resolveCache)
    .where(eq(resolveCache.cacheKey, cacheKey))
    .get();
  if (existing) {
    db.update(resolveCache)
      .set({ body, status, expiresAt })
      .where(eq(resolveCache.cacheKey, cacheKey))
      .run();
  } else {
    db.insert(resolveCache)
      .values({ cacheKey, body, status, expiresAt })
      .run();
  }
  // Opportunistic prune of expired rows (cheap, bounded).
  db.delete(resolveCache).where(lt(resolveCache.expiresAt, new Date())).run();
}

export function recordResolveMetric(latencyMs: number, status: number) {
  const db = getDb();
  const now = new Date();
  db.insert(resolveMetrics)
    .values({
      id: crypto.randomUUID(),
      latencyMs: Math.max(0, Math.round(latencyMs)),
      status,
      createdAt: now,
    })
    .run();
  if (status === 502) bumpGateway502();
  // Keep last 24h only.
  const cutoff = new Date(Date.now() - METRICS_KEEP_MS);
  db.delete(resolveMetrics).where(lt(resolveMetrics.createdAt, cutoff)).run();
}

function ensureCatalogMetrics() {
  const db = getDb();
  const row = db.select().from(catalogMetrics).where(eq(catalogMetrics.id, "default")).get();
  if (!row) {
    db.insert(catalogMetrics)
      .values({
        id: "default",
        snapshotHits: 0,
        snapshotMisses: 0,
        gateway502: 0,
        updatedAt: new Date(),
      })
      .run();
  }
}

export function bumpSnapshotHit() {
  ensureCatalogMetrics();
  getDb()
    .update(catalogMetrics)
    .set({
      snapshotHits: sql`${catalogMetrics.snapshotHits} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(catalogMetrics.id, "default"))
    .run();
}

export function bumpSnapshotMiss() {
  ensureCatalogMetrics();
  getDb()
    .update(catalogMetrics)
    .set({
      snapshotMisses: sql`${catalogMetrics.snapshotMisses} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(catalogMetrics.id, "default"))
    .run();
}

export function bumpGateway502() {
  ensureCatalogMetrics();
  getDb()
    .update(catalogMetrics)
    .set({
      gateway502: sql`${catalogMetrics.gateway502} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(catalogMetrics.id, "default"))
    .run();
}

export function getResolveMetricsSummary() {
  const db = getDb();
  const since = new Date(Date.now() - METRICS_KEEP_MS);
  const rows = db
    .select()
    .from(resolveMetrics)
    .where(gt(resolveMetrics.createdAt, since))
    .orderBy(desc(resolveMetrics.createdAt))
    .all();

  const latencies = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const p95 =
    latencies.length === 0
      ? null
      : latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))];

  ensureCatalogMetrics();
  const cat = db.select().from(catalogMetrics).where(eq(catalogMetrics.id, "default")).get();
  const hits = cat?.snapshotHits ?? 0;
  const misses = cat?.snapshotMisses ?? 0;
  const total = hits + misses;

  return {
    resolveCount24h: rows.length,
    resolveP95Ms: p95,
    resolve502Count: rows.filter((r) => r.status === 502).length,
    gateway502Total: cat?.gateway502 ?? 0,
    snapshotHits: hits,
    snapshotMisses: misses,
    snapshotHitRate: total > 0 ? Math.round((hits / total) * 1000) / 10 : null,
  };
}
