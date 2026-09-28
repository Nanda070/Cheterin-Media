import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import {
  catalogMetrics,
  providerSlaSamples,
  resolveCache,
  resolveMetrics,
} from "@/lib/db/schema";
import {
  allowRateLimit,
  clientIpFromHeaders,
  rateLimitKey,
} from "@/lib/http/rate-limit";
import { normalizeTrustProvider } from "@/lib/watch/source-trust-shared";

/** Keep resolve hits warm longer so repeat watches skip bridge round-trips. */
const RESOLVE_TTL_MS = 5 * 60_000;
const METRICS_KEEP_MS = 24 * 60 * 60 * 1000;
const SLA_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** Per-IP sliding window for `/api/watch/resolve` (shared Redis in prod — D12 / Phase C). */
export const RESOLVE_RATE_LIMIT = { max: 80, windowMs: 60_000 } as const;

/**
 * Same client-IP helper as D12: prefer `CF-Connecting-IP`;
 * XFF / X-Real-IP only when `RATE_LIMIT_TRUST_FORWARDED=1`.
 */
export function clientIpFromRequest(req: Request): string {
  return clientIpFromHeaders(req);
}

/**
 * Shared rate limit for watch resolve (Redis in prod, fail-closed;
 * memory only outside production).
 */
export async function checkResolveRateLimit(ip: string): Promise<boolean> {
  return allowRateLimit(
    rateLimitKey("watch-resolve", "ip", ip),
    RESOLVE_RATE_LIMIT,
  );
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

export function setResolveCached(
  cacheKey: string,
  body: string,
  status = 200,
  meta?: { slug?: string | null; shikimoriId?: number | null },
) {
  const db = getDb();
  const expiresAt = new Date(Date.now() + RESOLVE_TTL_MS);
  const existing = db
    .select()
    .from(resolveCache)
    .where(eq(resolveCache.cacheKey, cacheKey))
    .get();
  const slug = meta?.slug || existing?.slug || null;
  const shikimoriId =
    meta?.shikimoriId != null && Number.isFinite(meta.shikimoriId)
      ? Number(meta.shikimoriId)
      : existing?.shikimoriId || null;
  if (existing) {
    db.update(resolveCache)
      .set({ body, status, expiresAt, slug, shikimoriId })
      .where(eq(resolveCache.cacheKey, cacheKey))
      .run();
  } else {
    db.insert(resolveCache)
      .values({ cacheKey, body, status, expiresAt, slug, shikimoriId })
      .run();
  }
  db.delete(resolveCache).where(lt(resolveCache.expiresAt, new Date())).run();
}

export function invalidateResolveCache(opts: {
  slug?: string | null;
  shikimoriId?: number | null;
}) {
  const db = getDb();
  if (opts.shikimoriId && Number.isFinite(opts.shikimoriId)) {
    db.delete(resolveCache)
      .where(eq(resolveCache.shikimoriId, Number(opts.shikimoriId)))
      .run();
  }
  if (opts.slug) {
    db.delete(resolveCache).where(eq(resolveCache.slug, opts.slug)).run();
  }
}

export function recordResolveMetric(
  latencyMs: number,
  status: number,
  extra?: { provider?: string | null; slug?: string | null; shikimoriId?: number | null },
) {
  const db = getDb();
  const now = new Date();
  const latency = Math.max(0, Math.round(latencyMs));
  db.insert(resolveMetrics)
    .values({
      id: crypto.randomUUID(),
      latencyMs: latency,
      status,
      createdAt: now,
      provider: extra?.provider || null,
      slug: extra?.slug || null,
      shikimoriId:
        extra?.shikimoriId != null && Number.isFinite(extra.shikimoriId)
          ? Number(extra.shikimoriId)
          : null,
    })
    .run();
  if (status === 502) bumpGateway502();
  // Keep last 24h only.
  const cutoff = new Date(Date.now() - METRICS_KEEP_MS);
  db.delete(resolveMetrics).where(lt(resolveMetrics.createdAt, cutoff)).run();

  // Feed public source-trust / admin SLA from the same resolve outcome.
  const trustProvider = normalizeTrustProvider(extra?.provider);
  if (trustProvider) {
    const ok = status >= 200 && status < 400;
    db.insert(providerSlaSamples)
      .values({
        id: crypto.randomUUID(),
        provider: trustProvider,
        ok,
        latencyMs: latency,
        createdAt: now,
      })
      .run();
    const slaCutoff = new Date(Date.now() - SLA_KEEP_MS);
    db.delete(providerSlaSamples)
      .where(lt(providerSlaSamples.createdAt, slaCutoff))
      .run();
  }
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

export function getProviderHeatmap(hours = 24) {
  const db = getDb();
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const rows = db
    .select()
    .from(resolveMetrics)
    .where(gt(resolveMetrics.createdAt, since))
    .all();
  const by = new Map<
    string,
    { provider: string; count: number; fail: number; latencySum: number }
  >();
  for (const row of rows) {
    const key = row.provider || "unknown";
    const cur = by.get(key) || {
      provider: key,
      count: 0,
      fail: 0,
      latencySum: 0,
    };
    cur.count += 1;
    if (row.status >= 400) cur.fail += 1;
    cur.latencySum += row.latencyMs;
    by.set(key, cur);
  }
  return Array.from(by.values())
    .map((r) => ({
      provider: r.provider,
      count: r.count,
      failRate: r.count ? Math.round((r.fail / r.count) * 1000) / 10 : 0,
      avgMs: r.count ? Math.round(r.latencySum / r.count) : 0,
    }))
    .sort((a, b) => b.count - a.count);
}
