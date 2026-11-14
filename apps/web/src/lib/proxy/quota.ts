/**
 * Quotas + structured traffic logs for `/api/proxy/*`.
 *
 * Complements per-IP request rate limits in `hls-policy` / `rate-limit`:
 *   - sliding-window **byte budget** (bandwidth relay guard)
 *   - **concurrent** in-flight streams per IP
 *   - JSON-ish log lines for denials / sampled traffic (ops grep)
 *
 * Store (Phase C / D12 parity):
 *   - Production (`NODE_ENV=production`): Redis via `REDIS_URL` — **required**.
 *     Missing/unreachable Redis → fail-closed (deny). No process-local fallback.
 *   - Non-production: process-local memory by default; optional Redis when
 *     `REDIS_URL` is set and reachable (fail-open to memory on connect errors).
 *
 * **Multi-worker bypass while memory:** each Node worker has its own Map, so
 * caps are enforced per-process only (N workers ≈ N× softer). Use Redis in
 * prod so byte/concurrent counters are shared across workers.
 */

import { isRateLimitRedisRequired } from "@/lib/http/rate-limit";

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

const REDIS_KEY_PREFIX = "chetmedia:proxy:";
const REDIS_CONNECT_TIMEOUT_MS = 2_000;

type RedisClient = {
  connect(): Promise<unknown>;
  quit(): Promise<unknown>;
  isOpen: boolean;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
};

let redisClient: RedisClient | null = null;
let redisInit: Promise<RedisClient | null> | null = null;
/**
 * After a Redis failure, pause reconnect briefly then retry.
 * Permanent sticky disable left HLS proxy fail-closed after transient drops.
 */
const REDIS_RECONNECT_COOLDOWN_MS = 15_000;
let redisDisabledUntil = 0;
let redisWarned = false;
let prodMissingRedisWarned = false;

function redisReconnectPaused(): boolean {
  return Date.now() < redisDisabledUntil;
}

function markRedisUnavailable(err?: unknown, msg = "redis unavailable") {
  warnRedis(msg, err);
  redisDisabledUntil = Date.now() + REDIS_RECONNECT_COOLDOWN_MS;
  redisClient = null;
  redisInit = null;
}

function redisUrl(): string | undefined {
  const u = process.env.REDIS_URL?.trim();
  return u || undefined;
}

/** Production requires shared Redis for proxy quotas (no memory fallback). */
export function isProxyQuotaRedisRequired(): boolean {
  return isRateLimitRedisRequired();
}

function warnRedis(msg: string, err?: unknown) {
  if (redisWarned) return;
  redisWarned = true;
  const detail = err instanceof Error ? err.message : err ? String(err) : "";
  const fallback = isProxyQuotaRedisRequired()
    ? "proxy quotas fail-closed until Redis recovers (auto-retry)"
    : "using in-memory store";
  console.warn(
    `[proxy-quota] ${msg}${detail ? `: ${detail}` : ""} — ${fallback}`,
  );
}

function warnProdMissingRedis() {
  if (prodMissingRedisWarned) return;
  prodMissingRedisWarned = true;
  console.warn(
    "[proxy-quota] REDIS_URL unset in production — proxy quotas fail-closed (no memory fallback)",
  );
}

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

function toByteResultFromUsed(
  used: number,
  oldest: number,
  opts: ProxyByteQuotaOpts,
  allowed: boolean,
): ProxyByteQuotaResult {
  return {
    allowed,
    used,
    remaining: Math.max(0, opts.maxBytes - used),
    limit: opts.maxBytes,
    resetAt: oldest + opts.windowMs,
  };
}

function failClosedByteResult(opts: ProxyByteQuotaOpts): ProxyByteQuotaResult {
  const now = Date.now();
  return {
    allowed: false,
    used: opts.maxBytes,
    remaining: 0,
    limit: opts.maxBytes,
    resetAt: now + opts.windowMs,
  };
}

/** Inspect byte usage without recording (memory only). */
export function inspectProxyByteQuotaMemory(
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
 * True when adding `addBytes` would exceed the window budget (memory only).
 */
export function wouldExceedProxyByteQuotaMemory(
  ip: string,
  addBytes: number,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): boolean {
  const n = Math.max(0, Math.floor(Number(addBytes) || 0));
  if (n <= 0) return false;
  const cur = inspectProxyByteQuotaMemory(ip, opts, now);
  return cur.used + n > opts.maxBytes;
}

/**
 * Record transferred bytes toward the IP budget (memory only).
 */
export function recordProxyBytesMemory(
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

/** Try to take one concurrent slot (memory only). False when already at max. */
export function tryAcquireProxyConcurrentMemory(
  ip: string,
  opts: ProxyConcurrentOpts = PROXY_CONCURRENT,
): boolean {
  const key = normalizeIp(ip);
  const cur = concurrentCounts.get(key) ?? 0;
  if (cur >= opts.max) return false;
  concurrentCounts.set(key, cur + 1);
  return true;
}

/** Release one concurrent slot (memory only; never goes below 0). */
export function releaseProxyConcurrentMemory(ip: string): void {
  const key = normalizeIp(ip);
  const cur = concurrentCounts.get(key) ?? 0;
  if (cur <= 1) {
    concurrentCounts.delete(key);
    return;
  }
  concurrentCounts.set(key, cur - 1);
}

export function inspectProxyConcurrentMemory(
  ip: string,
): { active: number } {
  return { active: concurrentCounts.get(normalizeIp(ip)) ?? 0 };
}

async function getRedisClient(): Promise<RedisClient | null> {
  if (!redisUrl()) return null;
  if (redisReconnectPaused()) return null;
  if (redisDisabledUntil > 0) {
    redisDisabledUntil = 0;
    redisWarned = false;
  }
  if (redisClient?.isOpen) return redisClient;
  if (redisInit) return redisInit;

  redisInit = (async () => {
    try {
      const { createClient } = await import("redis");
      const client = createClient({ url: redisUrl() }) as unknown as RedisClient;
      client.on("error", (err: unknown) => {
        markRedisUnavailable(err, "redis client error");
        try {
          void client.quit();
        } catch {
          /* ignore */
        }
      });
      await Promise.race([
        client.connect(),
        new Promise<never>((_, reject) => {
          setTimeout(
            () => reject(new Error("connect timeout")),
            REDIS_CONNECT_TIMEOUT_MS,
          );
        }),
      ]);
      redisClient = client;
      redisDisabledUntil = 0;
      redisWarned = false;
      return client;
    } catch (err) {
      markRedisUnavailable(err, "redis unavailable");
      return null;
    } finally {
      redisInit = null;
    }
  })();

  return redisInit;
}

/**
 * Sliding-window byte quota via Redis ZSET (member encodes bytes).
 * Returns null when Redis is unavailable.
 */
async function redisByteQuota(
  ip: string,
  opts: ProxyByteQuotaOpts,
  addBytes: number,
  peekOnly: boolean,
): Promise<ProxyByteQuotaResult | null> {
  const client = await getRedisClient();
  if (!client) return null;

  const now = Date.now();
  const key = REDIS_KEY_PREFIX + "bytes:" + normalizeIp(ip);
  const windowStart = String(now - opts.windowMs);
  const n = Math.max(0, Math.floor(Number(addBytes) || 0));

  // member = "ts:bytes:seq" so we can sum without a second structure
  const script = `
local key = KEYS[1]
local window_start = tonumber(ARGV[1])
local now = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])
local add_bytes = tonumber(ARGV[4])
local max_bytes = tonumber(ARGV[5])
local peek = tonumber(ARGV[6])
redis.call('ZREMRANGEBYSCORE', key, 0, window_start)
local members = redis.call('ZRANGE', key, 0, -1, 'WITHSCORES')
local used = 0
local oldest = now
for i = 1, #members, 2 do
  local member = members[i]
  local score = tonumber(members[i + 1])
  if i == 1 then oldest = score end
  local b = tonumber(string.match(member, '^[^:]+:(%d+)'))
  if b then used = used + b end
end
if peek == 1 then
  local allowed = used < max_bytes and 1 or 0
  return {allowed, used, oldest}
end
if add_bytes > 0 then
  used = used + add_bytes
  local seq = redis.call('ZCARD', key)
  redis.call('ZADD', key, now, now .. ':' .. add_bytes .. ':' .. seq)
  redis.call('PEXPIRE', key, ttl)
end
local allowed = used <= max_bytes and 1 or 0
return {allowed, used, oldest}
`;

  try {
    const raw = (await client.eval(script, {
      keys: [key],
      arguments: [
        windowStart,
        String(now),
        String(Math.max(opts.windowMs, 1000)),
        String(n),
        String(opts.maxBytes),
        peekOnly ? "1" : "0",
      ],
    })) as [number | string, number | string, number | string];

    const allowed = Number(raw[0]) === 1;
    const used = Number(raw[1]) || 0;
    const oldest = Number(raw[2]) || now;
    return toByteResultFromUsed(used, oldest, opts, allowed);
  } catch (err) {
    markRedisUnavailable(err, "redis byte eval failed");
    return null;
  }
}

async function redisAcquireConcurrent(
  ip: string,
  opts: ProxyConcurrentOpts,
): Promise<boolean | null> {
  const client = await getRedisClient();
  if (!client) return null;

  const key = REDIS_KEY_PREFIX + "conc:" + normalizeIp(ip);
  const script = `
local key = KEYS[1]
local max = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local cur = tonumber(redis.call('GET', key) or '0')
if cur >= max then
  return 0
end
cur = redis.call('INCR', key)
redis.call('PEXPIRE', key, ttl)
if cur > max then
  redis.call('DECR', key)
  return 0
end
return 1
`;

  try {
    const raw = await client.eval(script, {
      keys: [key],
      // TTL generous — slots released explicitly; expire is a safety net
      arguments: [String(opts.max), String(10 * 60 * 1000)],
    });
    return Number(raw) === 1;
  } catch (err) {
    markRedisUnavailable(err, "redis concurrent acquire failed");
    return null;
  }
}

async function redisReleaseConcurrent(ip: string): Promise<boolean> {
  const client = await getRedisClient();
  if (!client) return false;

  const key = REDIS_KEY_PREFIX + "conc:" + normalizeIp(ip);
  const script = `
local key = KEYS[1]
local cur = tonumber(redis.call('GET', key) or '0')
if cur <= 1 then
  redis.call('DEL', key)
  return 0
end
return redis.call('DECR', key)
`;

  try {
    await client.eval(script, { keys: [key], arguments: [] });
    return true;
  } catch (err) {
    markRedisUnavailable(err, "redis concurrent release failed");
    return false;
  }
}

async function redisInspectConcurrent(ip: string): Promise<number | null> {
  const client = await getRedisClient();
  if (!client) return null;
  const key = REDIS_KEY_PREFIX + "conc:" + normalizeIp(ip);
  try {
    const raw = await client.eval(
      `return tonumber(redis.call('GET', KEYS[1]) or '0')`,
      { keys: [key], arguments: [] },
    );
    return Number(raw) || 0;
  } catch (err) {
    markRedisUnavailable(err, "redis concurrent inspect failed");
    return null;
  }
}

async function withByteStore(
  ip: string,
  opts: ProxyByteQuotaOpts,
  addBytes: number,
  peekOnly: boolean,
  now = Date.now(),
): Promise<ProxyByteQuotaResult> {
  if (redisUrl()) {
    const fromRedis = await redisByteQuota(ip, opts, addBytes, peekOnly);
    if (fromRedis) return fromRedis;
  } else if (isProxyQuotaRedisRequired()) {
    warnProdMissingRedis();
  }

  if (isProxyQuotaRedisRequired()) {
    return failClosedByteResult(opts);
  }

  if (peekOnly) {
    return inspectProxyByteQuotaMemory(ip, opts, now);
  }
  return recordProxyBytesMemory(ip, addBytes, opts, now);
}

/** Inspect byte usage without recording (Redis in prod / memory otherwise). */
export async function inspectProxyByteQuota(
  ip: string,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): Promise<ProxyByteQuotaResult> {
  return withByteStore(ip, opts, 0, true, now);
}

/**
 * True when adding `addBytes` would exceed the window budget
 * (does not record). Treat missing/unknown Content-Length as 0 here —
 * the stream path still hard-caps via `recordProxyBytes` + body limits.
 */
export async function wouldExceedProxyByteQuota(
  ip: string,
  addBytes: number,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): Promise<boolean> {
  const n = Math.max(0, Math.floor(Number(addBytes) || 0));
  if (n <= 0) return false;
  if (isProxyQuotaRedisRequired() && !redisUrl()) {
    warnProdMissingRedis();
    return true;
  }
  const cur = await inspectProxyByteQuota(ip, opts, now);
  return cur.used + n > opts.maxBytes;
}

/**
 * Record transferred bytes toward the IP budget.
 * Always records when `bytes > 0`; `allowed` is false if the window is
 * already over (or this chunk pushes it over).
 */
export async function recordProxyBytes(
  ip: string,
  bytes: number,
  opts: ProxyByteQuotaOpts = PROXY_BYTE_QUOTA,
  now = Date.now(),
): Promise<ProxyByteQuotaResult> {
  return withByteStore(ip, opts, bytes, false, now);
}

/** Try to take one concurrent slot. False when already at max / fail-closed. */
export async function tryAcquireProxyConcurrent(
  ip: string,
  opts: ProxyConcurrentOpts = PROXY_CONCURRENT,
): Promise<boolean> {
  if (redisUrl()) {
    const fromRedis = await redisAcquireConcurrent(ip, opts);
    if (fromRedis != null) return fromRedis;
  } else if (isProxyQuotaRedisRequired()) {
    warnProdMissingRedis();
  }

  if (isProxyQuotaRedisRequired()) {
    return false;
  }

  return tryAcquireProxyConcurrentMemory(ip, opts);
}

/** Release one concurrent slot (never goes below 0). */
export async function releaseProxyConcurrent(ip: string): Promise<void> {
  if (redisUrl()) {
    const ok = await redisReleaseConcurrent(ip);
    if (ok) return;
    // Redis down mid-flight: still try memory in non-prod
  } else if (isProxyQuotaRedisRequired()) {
    return;
  }

  if (!isProxyQuotaRedisRequired()) {
    releaseProxyConcurrentMemory(ip);
  }
}

export async function inspectProxyConcurrent(
  ip: string,
): Promise<{ active: number }> {
  if (redisUrl()) {
    const n = await redisInspectConcurrent(ip);
    if (n != null) return { active: n };
  }
  if (isProxyQuotaRedisRequired()) {
    return { active: 0 };
  }
  return inspectProxyConcurrentMemory(ip);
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
      void recordProxyBytes(opts.ip, total, quotaOpts);
    }
    opts.onComplete?.({ bytes: total, truncated, error });
  };

  // cancel() must go through the reader start() holds — src.cancel() on a
  // locked stream rejects (ERR_INVALID_STATE) and leaves upstream downloading.
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      reader = src.getReader();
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
    cancel(reason) {
      finish(false);
      return reader?.cancel(reason).catch(() => {});
    },
  });
}

/** Test helper — clears memory stores. Not for production request paths. */
export function resetProxyQuotaStoreForTests(): void {
  byteBuckets.clear();
  concurrentCounts.clear();
  bytePruneCounter = 0;
  okLogCounter = 0;
  redisDisabledUntil = 0;
  redisWarned = false;
  prodMissingRedisWarned = false;
  redisInit = null;
}
