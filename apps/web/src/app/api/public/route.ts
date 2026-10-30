import { NextResponse } from "next/server";
import { CHANGELOG_ENTRIES } from "@/lib/changelog/entries";
import { WHATS_NEW } from "@/lib/whats-new";
import { getDb } from "@/lib/db";
import { siteMaintenance, statusIncidents, fanApiKeys } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import { getPublicStatus } from "@/lib/status/public";
import { getCatalogIndex, readCatalogSnapshot } from "@/lib/catalog/snapshot";
import {
  fanApiKeyFromRequest,
  fanKeyHashesEqual,
  fanKeyState,
  hashFanApiKey,
  isFanApiKeyShape,
} from "@/lib/api/fan-key";
import {
  consumeRateLimit,
  clientIpFromHeaders,
  rateLimitHeaders,
  rateLimitKey,
  type RateLimitResult,
} from "@/lib/http/rate-limit";
import { parseSearchParams } from "@/lib/validation/http";
import { PUBLIC_API_VERSION, publicApiQuerySchema } from "@/lib/validation/public-api";

export const dynamic = "force-dynamic";

const IP_RATE = { max: 120, windowMs: 60_000 } as const;
const BAD_KEY_RATE = { max: 20, windowMs: 60_000 } as const;
const DEFAULT_PAGE = 20;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "X-Api-Key, Content-Type",
  "Access-Control-Expose-Headers":
    "Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, extra?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...extra } });
}

/** Consistent error shape: `{ error, apiVersion, message? }`. */
function fail(error: string, status: number, extra?: Record<string, string>) {
  return json({ error, apiVersion: PUBLIC_API_VERSION }, status, extra);
}

function limited(r: RateLimitResult) {
  return fail("rate_limited", 429, rateLimitHeaders(r));
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/** Public JSON API (changelog / status / fan / catalog). */
export async function GET(req: Request) {
  const ip = clientIpFromHeaders(req);
  const ipRl = await consumeRateLimit(rateLimitKey("public-api", "ip", ip), IP_RATE);
  if (!ipRl.allowed) return limited(ipRl);
  const rl = rateLimitHeaders(ipRl);

  const parsed = parseSearchParams(new URL(req.url), publicApiQuerySchema);
  if (!parsed.ok) {
    for (const [k, v] of Object.entries(CORS)) parsed.response.headers.set(k, v);
    return parsed.response;
  }
  const { resource, limit, cursor } = parsed.data;

  if (resource === "changelog") {
    return json(
      {
        apiVersion: PUBLIC_API_VERSION,
        whatsNew: WHATS_NEW,
        entries: CHANGELOG_ENTRIES.slice(0, 30),
      },
      200,
      rl,
    );
  }

  if (resource === "status") {
    const status = await getPublicStatus();
    const incidents = getDb()
      .select()
      .from(statusIncidents)
      .orderBy(desc(statusIncidents.startedAt))
      .limit(20)
      .all();
    const maint = getDb()
      .select()
      .from(siteMaintenance)
      .where(eq(siteMaintenance.id, "default"))
      .get();
    return json(
      {
        apiVersion: PUBLIC_API_VERSION,
        ...status,
        maintenance: Boolean(maint?.enabled),
        maintenanceMessage: maint?.message || null,
        incidents: incidents.map((i) => ({
          id: i.id,
          title: i.title,
          severity: i.severity,
          status: i.status,
          startedAt: i.startedAt.toISOString(),
          resolvedAt: i.resolvedAt?.toISOString() || null,
        })),
      },
      200,
      rl,
    );
  }

  if (resource === "fan" || resource === "catalog") {
    // Header-only: never accept ?key= (leaks into logs / Referer / history).
    const key = fanApiKeyFromRequest(req);
    if (!key) return fail("api_key_required", 401, rl);

    // Throttle bad-key guessing per IP.
    const badRl = await consumeRateLimit(rateLimitKey("public-api", "badkey", ip), BAD_KEY_RATE);
    if (!badRl.allowed) return limited(badRl);

    const hash = isFanApiKeyShape(key) ? hashFanApiKey(key) : "";
    const row = hash
      ? getDb().select().from(fanApiKeys).where(eq(fanApiKeys.keyHash, hash)).get()
      : undefined;
    if (!row || !fanKeyHashesEqual(row.keyHash, hash)) return fail("invalid_key", 403, rl);
    const state = fanKeyState(row);
    if (state !== "ok") return fail(`key_${state}`, 403, rl);

    const keyRl = await consumeRateLimit(rateLimitKey("public-api", "key", row.id), {
      max: Math.max(1, Math.min(row.rateLimitPerMin || 60, 600)),
      windowMs: 60_000,
    });
    if (!keyRl.allowed) return limited(keyRl);
    const keyHeaders = rateLimitHeaders(keyRl);

    getDb()
      .update(fanApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(fanApiKeys.id, row.id))
      .run();

    if (resource === "catalog") {
      const all = getCatalogIndex();
      const take = limit ?? DEFAULT_PAGE;
      const start = cursor ?? 0;
      const page = all.slice(start, start + take);
      const next = start + page.length;
      return json(
        {
          apiVersion: PUBLIC_API_VERSION,
          total: all.length,
          items: page.map((c) => ({
            id: c.id,
            slug: (c as { slug?: string }).slug ?? null,
            title: c.title || c.title_en || null,
            year: c.year ?? null,
            type: c.type ?? null,
            isOngoing: Boolean(c.is_ongoing),
            episodesTotal: c.episodes_total ?? null,
          })),
          nextCursor: next < all.length ? next : null,
        },
        200,
        keyHeaders,
      );
    }

    const snap = readCatalogSnapshot();
    return json(
      {
        apiVersion: PUBLIC_API_VERSION,
        ok: true,
        catalogCount: snap?.results?.length || 0,
        sample: (snap?.results || []).slice(0, 5).map((c) => ({
          slug: (c as { slug?: string }).slug,
          title: c.title || c.title_en,
        })),
      },
      200,
      keyHeaders,
    );
  }

  return json(
    {
      apiVersion: PUBLIC_API_VERSION,
      endpoints: [
        "?resource=changelog",
        "?resource=status",
        "?resource=fan (header X-Api-Key)",
        "?resource=catalog&limit=&cursor= (header X-Api-Key)",
      ],
      docs: "/developers",
    },
    200,
    rl,
  );
}
