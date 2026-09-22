/**
 * In-memory sliding-window rate limiter (per Node process).
 *
 * Fine for the current single-VPS / single `chetmedia-web` process shape.
 *
 * Multi-instance caveat: buckets live in a process-local `Map` and are **not**
 * shared across Node processes, workers, or hosts. With N processes, effective
 * limits become roughly N× looser. Prefer Cloudflare / nginx edge limits for
 * coarse abuse; switch to a shared store (Redis) only when we actually run
 * multi-node — Redis is intentionally deferred (not in the runtime stack).
 *
 * Key convention: use {@link rateLimitKey} so scopes stay consistent, e.g.
 * `rateLimitKey("login", "ip", ip)` → `login:ip:<ip>`.
 */

export type RateLimitOpts = { max: number; windowMs: number };

export type RateLimitResult = {
  allowed: boolean;
  /** Hits remaining in the window after this check (0 when blocked / at cap). */
  remaining: number;
  /** Unix ms when the oldest hit in the window expires (approx. reset). */
  resetAt: number;
  /** Seconds until the client may retry (ceil); for `Retry-After`. */
  retryAfterSec: number;
  limit: number;
};

type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();

/** Cap Map growth; prune empty/stale buckets periodically. */
const MAX_BUCKETS = 20_000;
let pruneCounter = 0;

type HeaderGetter = { get(name: string): string | null };

/** Prefer CF-Connecting-IP, then XFF / X-Real-IP (works with Request or next/headers). */
export function clientIpFromHeaderList(h: HeaderGetter): string {
  // Cloudflare sets the real client IP here; XFF alone can collapse RF users
  // onto a shared edge hop and trip per-IP limits as a group.
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xf = h.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || "unknown";
  return h.get("x-real-ip")?.trim() || "unknown";
}

export function clientIpFromHeaders(req: Request): string {
  return clientIpFromHeaderList(req.headers);
}

/**
 * Stable per-route key: `rateLimitKey("reports", "ip", ip)` → `reports:ip:<ip>`.
 * Empty / null parts become `"unknown"`.
 */
export function rateLimitKey(
  route: string,
  ...parts: Array<string | number | null | undefined>
): string {
  const scope = String(route || "route").trim() || "route";
  const rest = parts.map((p) => {
    const s = String(p ?? "unknown").trim();
    return s || "unknown";
  });
  return [scope, ...rest].join(":");
}

function maybeGc(now: number) {
  pruneCounter += 1;
  if (pruneCounter % 64 !== 0 && buckets.size < MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    // Drop buckets with no recent hits (use a generous 1h idle).
    if (!bucket.hits.length || now - bucket.hits[bucket.hits.length - 1]! > 60 * 60 * 1000) {
      buckets.delete(key);
    }
  }
  // Hard cap: drop oldest-looking keys if still oversized.
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS;
    let dropped = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      dropped += 1;
      if (dropped >= overflow) break;
    }
  }
}

function pruneBucket(key: string, windowMs: number, now: number): Bucket {
  maybeGc(now);
  const bucket = buckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  buckets.set(key, bucket);
  return bucket;
}

function toResult(
  hits: number[],
  opts: RateLimitOpts,
  allowed: boolean,
  now: number,
): RateLimitResult {
  const oldest = hits[0] ?? now;
  const resetAt = oldest + opts.windowMs;
  const remaining = Math.max(0, opts.max - hits.length);
  const retryAfterSec = allowed
    ? 0
    : Math.max(1, Math.ceil((resetAt - now) / 1000));
  return {
    allowed,
    remaining,
    resetAt,
    retryAfterSec,
    limit: opts.max,
  };
}

/** Inspect without recording a hit. */
export function inspectRateLimit(
  key: string,
  opts: RateLimitOpts,
): RateLimitResult {
  const now = Date.now();
  const bucket = pruneBucket(key, opts.windowMs, now);
  const atCap = bucket.hits.length >= opts.max;
  return toResult(bucket.hits, opts, !atCap, now);
}

/** True when the key is already at/over max (does not record a hit). */
export function isRateLimited(
  key: string,
  opts: RateLimitOpts,
): boolean {
  return !inspectRateLimit(key, opts).allowed;
}

/**
 * Record a hit when under the limit. Prefer this when you need Retry-After /
 * X-RateLimit-* headers on 429 responses.
 */
export function consumeRateLimit(
  key: string,
  opts: RateLimitOpts,
): RateLimitResult {
  const now = Date.now();
  const bucket = pruneBucket(key, opts.windowMs, now);
  if (bucket.hits.length >= opts.max) {
    return toResult(bucket.hits, opts, false, now);
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return toResult(bucket.hits, opts, true, now);
}

/** Returns true if the request is allowed (records a hit when under the limit). */
export function allowRateLimit(
  key: string,
  opts: RateLimitOpts,
): boolean {
  return consumeRateLimit(key, opts).allowed;
}

/**
 * Standard rate-limit response headers (framework-agnostic).
 * Include `Retry-After` only when the request was denied.
 */
export function rateLimitHeaders(
  result: RateLimitResult,
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000)),
  };
  if (!result.allowed) {
    headers["Retry-After"] = String(result.retryAfterSec);
  }
  return headers;
}

/** Test helper — clears all buckets. Not for production request paths. */
export function resetRateLimitStoreForTests(): void {
  buckets.clear();
  pruneCounter = 0;
}

/** Login: all password / 2FA posts per IP. */
export const LOGIN_IP_RATE = { max: 25, windowMs: 15 * 60 * 1000 } as const;

/** Login: failed password attempts per account (or typed login). */
export const LOGIN_ACCOUNT_FAIL_RATE = { max: 10, windowMs: 15 * 60 * 1000 } as const;
