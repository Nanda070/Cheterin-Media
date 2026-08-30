/**
 * Simple in-memory sliding-window rate limiter (per process).
 * Fine for single-node / small VPS; not shared across replicas.
 */

type Bucket = { hits: number[]; };

const buckets = new Map<string, Bucket>();

export function clientIpFromHeaders(req: Request): string {
  // Cloudflare sets the real client IP here; XFF alone can collapse RF users
  // onto a shared edge hop and trip per-IP limits as a group.
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Returns true if the request is allowed. */
export function allowRateLimit(
  key: string,
  opts: { max: number; windowMs: number },
): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < opts.windowMs);
  if (bucket.hits.length >= opts.max) {
    buckets.set(key, bucket);
    return false;
  }
  bucket.hits.push(now);
  buckets.set(key, bucket);
  return true;
}
