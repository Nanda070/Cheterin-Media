/**
 * Simple in-memory sliding-window rate limiter (per process).
 * Fine for single-node / small VPS; not shared across replicas.
 */

type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();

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

function pruneBucket(key: string, windowMs: number, now: number): Bucket {
  const bucket = buckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);
  buckets.set(key, bucket);
  return bucket;
}

/** True when the key is already at/over max (does not record a hit). */
export function isRateLimited(
  key: string,
  opts: { max: number; windowMs: number },
): boolean {
  const bucket = pruneBucket(key, opts.windowMs, Date.now());
  return bucket.hits.length >= opts.max;
}

/** Returns true if the request is allowed (records a hit when under the limit). */
export function allowRateLimit(
  key: string,
  opts: { max: number; windowMs: number },
): boolean {
  const now = Date.now();
  const bucket = pruneBucket(key, opts.windowMs, now);
  if (bucket.hits.length >= opts.max) {
    return false;
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return true;
}

/** Login: all password / 2FA posts per IP. */
export const LOGIN_IP_RATE = { max: 25, windowMs: 15 * 60 * 1000 } as const;

/** Login: failed password attempts per account (or typed login). */
export const LOGIN_ACCOUNT_FAIL_RATE = { max: 10, windowMs: 15 * 60 * 1000 } as const;
