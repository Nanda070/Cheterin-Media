/**
 * Quotas + structured traffic logs for `/api/proxy/*`.
 *
 * Complements per-IP request rate limits in `hls-policy` / `rate-limit`:
 *   - sliding-window **byte budget** (bandwidth relay guard)
 *   - **concurrent** in-flight streams per IP
 *   - JSON-ish log lines for denials / sampled traffic (ops grep)
 *
 * Process-local memory is intentional for single-node prod; still useful
 * defense-in-depth under multi-worker (each worker enforces its own caps).
 */

export type ProxyByteQuotaOpts = {
  /** Max bytes transferred (proxy → client) per window. */
  maxBytes: number;
  windowMs: number;
};

export type ProxyConcurrentOpts = {
  /** Max simultaneous in-flight proxy responses per IP. */
  max: number;
};

/** ~256 MiB/min — one high-bitrate HLS viewer with headroom; not an open relay. */
export const PROXY_BYTE_QUOTA: ProxyByteQuotaOpts = {
  maxBytes: 256 * 1024 * 1024,
  windowMs: 60_000,
} as const;

/** Playlist + several segments; blocks parallel download scrapers. */
export const PROXY_CONCURRENT: ProxyConcurrentOpts = { max: 8 } as const;

/** Sample successful traffic logs (1 = every request; 20 ≈ 5%). */
export const PROXY_LOG_SAMPLE_EVERY = 20;

type ByteHit = { t: number; bytes: number };
type ByteBucket = { hits: ByteHit[] };

const byteBuckets = new Map<string, ByteBucket>();
const concurrentCounts = new Map<string, number>();

const MAX_BYTE_BUCKETS = 20_000;
let bytePruneCounter = 0;

function normalizeIp(ip: string): string {
  const s = (ip || "").trim();
  return s || "unknown";
}

function maybeGcBytes(now: number) {
  bytePruneCounter += 1;
  if (bytePruneCounter % 64 !== 0 && byteBuckets.size < MAX_BYTE_BUCKETS) return;
  for (const [key, bucket] of byteBuckets) {
    if (
      !bucket.hits.length ||
      now - bucket.hits[bucket.hits.length - 1]!.t > 60 * 60 * 1000
    ) {
      byteBuckets.delete(key);
    }
  }
  if (byteBuckets.size > MAX_BYTE_BUCKETS) {
    const overflow = byteBuckets.size - MAX_BYTE_BUCKETS;
    let dropped = 0;
    for (const key of byteBuckets.keys()) {
      byteBuckets.delete(key);
      dropped += 1;
      if (dropped >= overflow) break;
    }
  }
}

function pruneByteBucket(
  key: string,
  windowMs: number,
  now: number,
): ByteBucket {
  maybeGcBytes(now);
  const bucket = byteBuckets.get(key) || { hits: [] };
  bucket.hits = bucket.hits.filter((h) => now - h.t < windowMs);
  byteBuckets.set(key, bucket);
  return bucket;
}

function sumBytes(hits: ByteHit[]): number {
  let n = 0;
  for (const h of hits) n += h.bytes;
  return n;
}

export type ProxyByteQuotaResult = {
  allowed: boolean;
  /** Bytes already counted in the window (after this op when recording). */
  used: number;
  remaining: number;
  limit: number;
  resetAt: number;
};

function toByteResult(
  hits: ByteHit[],
  opts: ProxyByteQuotaOpts,
  allowed: boolean,
  now: number,
): ProxyByteQuotaResult {
  const used = sumBytes(hits);
  const oldest = hits[0]?.t ?? now;
  return {
    allowed,
    used,
    remaining: Math.max(0, opts.maxBytes - used),
    limit: opts.maxBytes,
    resetAt: oldest + opts.windowMs,
  };
}

/** Inspect byte usage without recording. */
export function inspectProxyByteQuota(
  ip: string,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): ProxyByteQuotaResult {
  const key = normalizeIp(ip);
  const bucket = pruneByteBucket(key, opts.windowMs, now);
  const used = sumBytes(bucket.hits);
  return toByteResult(bucket.hits, opts, used < opts.maxBytes, now);
}

/**
 * True when adding `addBytes` would exceed the window budget
 * (does not record). Treat missing/unknown Content-Length as 0 here —
 * the stream path still hard-caps via `recordProxyBytes` + body limits.
 */
export function wouldExceedProxyByteQuota(
  ip: string,
  addBytes: number,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): boolean {
  const n = Math.max(0, Math.floor(Number(addBytes) || 0));
  if (n <= 0) return false;
  const cur = inspectProxyByteQuota(ip, opts, now);
  return cur.used + n > opts.maxBytes;
}

/**
 * Record transferred bytes toward the IP budget.
 * Always records when `bytes > 0`; `allowed` is false if the window is
 * already over (or this chunk pushes it over).
 */
export function recordProxyBytes(
  ip: string,
  bytes: number,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): ProxyByteQuotaResult {
  const key = normalizeIp(ip);
  const n = Math.max(0, Math.floor(Number(bytes) || 0));
  const bucket = pruneByteBucket(key, opts.windowMs, now);
  const usedBefore = sumBytes(bucket.hits);
  if (n > 0) {
    bucket.hits.push({ t: now, bytes: n });
    byteBuckets.set(key, bucket);
  }
  const used = usedBefore + n;
  const allowed = used <= opts.maxBytes;
  return toByteResult(bucket.hits, opts, allowed, now);
}

/** Try to take one concurrent slot. False when already at max. */
export function tryAcquireProxyConcurrent(
  ip: string,
  opts: ProxyConcurrentOpts = PROXY_CONCURRENT,
): boolean {
  const key = normalizeIp(ip);
  const cur = concurrentCounts.get(key) ?? 0;
  if (cur >= opts.max) return false;
  concurrentCounts.set(key, cur + 1);
  return true;
}

/** Release one concurrent slot (never goes below 0). */
export function releaseProxyConcurrent(ip: string): void {
  const key = normalizeIp(ip);
  const cur = concurrentCounts.get(key) ?? 0;
  if (cur <= 1) {
    concurrentCounts.delete(key);
    return;
  }
  concurrentCounts.set(key, cur - 1);
}

export function inspectProxyConcurrent(
  ip: string,
): { active: number } {
  return { active: concurrentCounts.get(normalizeIp(ip)) ?? 0 };
}

export type ProxyLogEvent = {
  event:
    | "proxy_ok"
    | "proxy_deny_rate"
    | "proxy_deny_concurrent"
    | "proxy_deny_bytes"
    | "proxy_deny_policy"
    | "proxy_error";
  ip: string;
  path?: string;
  host?: string;
  bytes?: number;
  status?: number;
  reason?: string;
  kind?: "playlist" | "segment" | "unknown";
};

/**
 * Structured one-line log for ops (`[proxy]` prefix).
 * Returns the line (tests assert shape); also prints via console.
 */
export function formatProxyLogLine(evt: ProxyLogEvent): string {
  const payload: Record<string, string | number | undefined> = {
    event: evt.event,
    ip: normalizeIp(evt.ip),
  };
  if (evt.path) payload.path = evt.path;
  if (evt.host) payload.host = evt.host;
  if (evt.kind) payload.kind = evt.kind;
  if (evt.reason) payload.reason = evt.reason;
  if (typeof evt.status === "number") payload.status = evt.status;
  if (typeof evt.bytes === "number") payload.bytes = evt.bytes;
  return `[proxy] ${JSON.stringify(payload)}`;
}

export function logProxyEvent(evt: ProxyLogEvent): void {
  const line = formatProxyLogLine(evt);
  if (
    evt.event === "proxy_ok" ||
    evt.event === "proxy_deny_policy"
  ) {
    console.info(line);
  } else {
    console.warn(line);
  }
}

/** Deterministic sample: log ~1/N successful transfers (by counter). */
let okLogCounter = 0;

export function shouldSampleProxyOkLog(
  every: number = PROXY_LOG_SAMPLE_EVERY,
): boolean {
  const n = Math.max(1, Math.floor(every) || 1);
  okLogCounter += 1;
  return okLogCounter % n === 0;
}

/**
 * Wrap an upstream body stream: count bytes, enforce remaining budget,
 * call `onComplete` once (success, error, or cancel).
 */
export function trackProxyBodyStream(
  src: ReadableStream<Uint8Array>,
  opts: {
    ip: string;
    /** Hard stop if cumulative bytes exceed this (usually remaining + slack). */
    maxBytes: number;
    byteQuota?: ProxyByteQuotaOpts;
    onComplete?: (info: {
      bytes: number;
      truncated: boolean;
      error?: unknown;
    }) => void;
  },
): ReadableStream<Uint8Array> {
  const quotaOpts = opts.byteQuota ?? PROXY_BYTE_QUOTA;
  let total = 0;
  let finished = false;
  const finish = (truncated: boolean, error?: unknown) => {
    if (finished) return;
    finished = true;
    if (total > 0) {
      recordProxyBytes(opts.ip, total, quotaOpts);
    }
    opts.onComplete?.({ bytes: total, truncated, error });
  };

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = src.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          total += value.byteLength;
          if (total > opts.maxBytes) {
            try {
              await reader.cancel();
            } catch {
              /* ignore */
            }
            controller.error(new Error("body_too_large"));
            finish(true, new Error("body_too_large"));
            return;
          }
          controller.enqueue(value);
        }
        controller.close();
        finish(false);
      } catch (e) {
        controller.error(e);
        finish(false, e);
      }
    },
    cancel() {
      void src.cancel();
      finish(false);
    },
  });
}

/** Test helper — clears memory stores. Not for production request paths. */
export function resetProxyQuotaStoreForTests(): void {
  byteBuckets.clear();
  concurrentCounts.clear();
  bytePruneCounter = 0;
  okLogCounter = 0;
}
