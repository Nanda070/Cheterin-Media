/**
 * Sliding-window rate limiter with pluggable store.
 *
 * Production (`NODE_ENV=production`): Redis via `REDIS_URL` is **required** for
 * shared auth/HLS/OTP limits. If Redis is unset or unreachable, async APIs
 * fail-closed (deny) — no process-local memory fallback (multi-process bypass).
 * After a Redis error, reconnect is retried after a short cooldown (not sticky
 * for the life of the process).
 *
 * Non-production: memory `Map` by default; optional Redis when `REDIS_URL` is
 * set and reachable (fail-open to memory on connect errors).
 *
 * Prefer the async APIs (`consumeRateLimit`, `allowRateLimit`, …) so a configured
 * Redis backend is actually shared across processes. Sync `*Memory` helpers stay
 * available for unit smoke and rare sync call sites.
 *
 * Key convention: use {@link rateLimitKey} so scopes stay consistent, e.g.
 * `rateLimitKey("login", "ip", ip)` → `login:ip:<ip>`.
 *
 * Client IP: prefer `CF-Connecting-IP`. `X-Forwarded-For` / `X-Real-IP` only when
 * `RATE_LIMIT_TRUST_FORWARDED=1` (trusted reverse proxy); otherwise ignored.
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

export type RateLimitBackend = "memory" | "redis";

/** Live probe result for admin / status health (`rateLimitBackend`). */
export type RateLimitBackendProbe = {
  /** Store actually usable right now (or `unavailable` when Redis required but down). */
  backend: RateLimitBackend | "unavailable";
  /** True when limits can be enforced as intended for this environment. */
  ok: boolean;
  /** `NODE_ENV=production` → Redis required. */
  required: boolean;
  /** `REDIS_URL` is set. */
  configured: boolean;
};

type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();
const REDIS_KEY_PREFIX = "chetmedia:rl:";
const REDIS_CONNECT_TIMEOUT_MS = 2_000;

/** Cap Map growth; prune empty/stale buckets periodically. */
const MAX_BUCKETS = 20_000;
let pruneCounter = 0;

type HeaderGetter = { get(name: string): string | null };

type RedisClient = {
  connect(): Promise<unknown>;
  quit(): Promise<unknown>;
  isOpen: boolean;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  ping(): Promise<string>;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
};

let redisClient: RedisClient | null = null;
let redisInit: Promise<RedisClient | null> | null = null;
/**
 * After a Redis connect/runtime failure, pause reconnect attempts briefly
 * (avoid storms) — then retry. A permanent sticky disable left production
 * fail-closed for hours after a transient socket drop (watch resolve + HLS).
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

/** Test helper — force the reconnect cooldown (production path uses mark on errors). */
export function forceRedisUnavailableForTests(cooldownMs = REDIS_RECONNECT_COOLDOWN_MS): void {
  redisDisabledUntil = Date.now() + Math.max(0, cooldownMs);
  redisClient = null;
  redisInit = null;
}

/** Test helper — whether reconnect attempts are currently paused. */
export function isRedisReconnectPausedForTests(): boolean {
  return redisReconnectPaused();
}

function redisUrl(): string | undefined {
  const u = process.env.REDIS_URL?.trim();
  return u || undefined;
}

/** Production requires a shared Redis store (no memory fallback). */
export function isRateLimitRedisRequired(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Trust `X-Forwarded-For` / `X-Real-IP` only when explicitly enabled.
 * Spoofable by clients unless a trusted proxy strips/overwrites them.
 * Cloudflare's `CF-Connecting-IP` is always preferred when present.
 */
export function rateLimitTrustsForwarded(): boolean {
  const v = process.env.RATE_LIMIT_TRUST_FORWARDED?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function warnRedis(msg: string, err?: unknown) {
  if (redisWarned) return;
  redisWarned = true;
  const detail = err instanceof Error ? err.message : err ? String(err) : "";
  const fallback = isRateLimitRedisRequired()
    ? "rate limits fail-closed until Redis recovers (auto-retry)"
    : "using in-memory store";
  console.warn(
    `[rate-limit] ${msg}${detail ? `: ${detail}` : ""} — ${fallback}`,
  );
}

function warnProdMissingRedis() {
  if (prodMissingRedisWarned) return;
  prodMissingRedisWarned = true;
  console.warn(
    "[rate-limit] REDIS_URL unset in production — rate limits fail-closed (no memory fallback)",
  );
}

/**
 * Which backend async APIs intend to use (env + NODE_ENV).
 * `"redis"` when `REDIS_URL` is set **or** Redis is required in production;
 * `"memory"` only in non-production without `REDIS_URL`.
 */
export function rateLimitBackendConfigured(): RateLimitBackend {
  if (redisUrl() || isRateLimitRedisRequired()) return "redis";
  return "memory";
}

/** Prefer CF-Connecting-IP; XFF / X-Real-IP only when trusted (see env). */
export function clientIpFromHeaderList(h: HeaderGetter): string {
  // Cloudflare sets the real client IP here; XFF alone can collapse RF users
  // onto a shared edge hop and trip per-IP limits as a group.
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;

  // Do not trust client-controlled forwarded headers unless ops explicitly
  // enable them behind a reverse proxy that overwrites/strips spoofed values.
  if (rateLimitTrustsForwarded()) {
    const xf = h.get("x-forwarded-for");
    if (xf) return xf.split(",")[0]?.trim() || "unknown";
    return h.get("x-real-ip")?.trim() || "unknown";
  }

  return "unknown";
}

export function clientIpFromHeaders(req: Request): string {
  return clientIpFromHeaderList(req.headers);
}

/**
 * Expand a (possibly compressed) IPv6 address to 8 hextets.
 * Returns null for malformed input or IPv4-mapped forms we don't need here.
 */
function expandIpv6Groups(ip: string): string[] | null {
  const clean = ip.replace(/^\[/, "").replace(/\]$/, "");
  if (!clean.includes(":") || clean.includes(".")) return null;
  const parts = clean.split("::");
  if (parts.length > 2) return null;
  if (parts.length === 1) {
    const groups = clean.split(":");
    return groups.length === 8 ? groups : null;
  }
  const head = parts[0] ? parts[0].split(":").filter(Boolean) : [];
  const tail = parts[1] ? parts[1].split(":").filter(Boolean) : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  return [...head, ...new Array(missing).fill("0"), ...tail];
}

/**
 * Coarse subnet grouping so abuse spread across nearby IPs (same office/VPN
 * block, or a botnet cycling addresses in one prefix) still trips a shared
 * limit. IPv4 → /24, IPv6 → /64. Falls back to the raw IP for anything we
 * can't parse (still safe — just no extra grouping for that address).
 */
export function subnetForIp(ip: string): string {
  const trimmed = (ip || "").trim();
  if (!trimmed || trimmed === "unknown") return "unknown";
  const v4 = trimmed.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  const groups = expandIpv6Groups(trimmed);
  if (groups) return `${groups.slice(0, 4).join(":")}::/64`;
  return trimmed;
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

function toResultFromCount(
  count: number,
  oldest: number,
  opts: RateLimitOpts,
  allowed: boolean,
  now: number,
): RateLimitResult {
  const resetAt = oldest + opts.windowMs;
  const remaining = Math.max(0, opts.max - count);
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

/** Deny without recording (prod Redis required but unavailable). */
function failClosedResult(opts: RateLimitOpts): RateLimitResult {
  const now = Date.now();
  return {
    allowed: false,
    remaining: 0,
    resetAt: now + opts.windowMs,
    retryAfterSec: Math.max(1, Math.ceil(opts.windowMs / 1000)),
    limit: opts.max,
  };
}

/** Inspect without recording a hit (memory only). */
export function inspectRateLimitMemory(
  key: string,
  opts: RateLimitOpts,
): RateLimitResult {
  const now = Date.now();
  const bucket = pruneBucket(key, opts.windowMs, now);
  const atCap = bucket.hits.length >= opts.max;
  return toResult(bucket.hits, opts, !atCap, now);
}

/** Record a hit when under the limit (memory only). */
export function consumeRateLimitMemory(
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

async function getRedisClient(): Promise<RedisClient | null> {
  if (!redisUrl()) return null;
  if (redisReconnectPaused()) return null;
  // Cooldown elapsed — allow a fresh warning if the next reconnect fails.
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
      // Healthy again — allow future error logs and clear any leftover cooldown.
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
 * Atomic sliding-window consume via Redis ZSET.
 * Returns null when Redis is unavailable (caller falls back or fails closed).
 */
async function redisConsume(
  key: string,
  opts: RateLimitOpts,
  peekOnly: boolean,
): Promise<RateLimitResult | null> {
  const client = await getRedisClient();
  if (!client) return null;

  const now = Date.now();
  const redisKey = REDIS_KEY_PREFIX + key;
  const windowStart = String(now - opts.windowMs);
  // Lua: prune → count → optional ZADD → return {allowed, count, oldest}
  const script = `
local key = KEYS[1]
local window_start = tonumber(ARGV[1])
local max = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
local peek = tonumber(ARGV[5])
redis.call('ZREMRANGEBYSCORE', key, 0, window_start)
local n = redis.call('ZCARD', key)
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local oldest_score = now
if oldest[2] ~= nil then
  oldest_score = tonumber(oldest[2])
end
if n >= max then
  return {0, n, oldest_score}
end
if peek == 0 then
  redis.call('ZADD', key, now, now .. '-' .. n)
  n = n + 1
  redis.call('PEXPIRE', key, ttl)
  if n == 1 then
    oldest_score = now
  end
else
  redis.call('PEXPIRE', key, ttl)
end
return {1, n, oldest_score}
`;

  try {
    const raw = (await client.eval(script, {
      keys: [redisKey],
      arguments: [
        windowStart,
        String(opts.max),
        String(now),
        String(Math.max(opts.windowMs, 1000)),
        peekOnly ? "1" : "0",
      ],
    })) as [number | string, number | string, number | string];

    const allowed = Number(raw[0]) === 1;
    const count = Number(raw[1]);
    const oldest = Number(raw[2]) || now;
    return toResultFromCount(count, oldest, opts, allowed, now);
  } catch (err) {
    markRedisUnavailable(err, "redis eval failed");
    return null;
  }
}

/**
 * Resolve Redis result or memory / fail-closed per environment.
 * Production never falls back to process-local memory.
 */
async function withRateLimitStore(
  key: string,
  opts: RateLimitOpts,
  peekOnly: boolean,
): Promise<RateLimitResult> {
  if (redisUrl()) {
    const fromRedis = await redisConsume(key, opts, peekOnly);
    if (fromRedis) return fromRedis;
  } else if (isRateLimitRedisRequired()) {
    warnProdMissingRedis();
  }

  if (isRateLimitRedisRequired()) {
    return failClosedResult(opts);
  }

  return peekOnly
    ? inspectRateLimitMemory(key, opts)
    : consumeRateLimitMemory(key, opts);
}

/** Inspect without recording a hit (Redis when configured, else memory / fail-closed). */
export async function inspectRateLimit(
  key: string,
  opts: RateLimitOpts,
): Promise<RateLimitResult> {
  return withRateLimitStore(key, opts, true);
}

/** True when the key is already at/over max (does not record a hit). */
export async function isRateLimited(
  key: string,
  opts: RateLimitOpts,
): Promise<boolean> {
  return !(await inspectRateLimit(key, opts)).allowed;
}

/**
 * Record a hit when under the limit. Prefer this when you need Retry-After /
 * X-RateLimit-* headers on 429 responses.
 * Uses Redis when `REDIS_URL` is set and reachable; memory only in non-prod;
 * fail-closed in production when Redis is missing/down.
 */
export async function consumeRateLimit(
  key: string,
  opts: RateLimitOpts,
): Promise<RateLimitResult> {
  return withRateLimitStore(key, opts, false);
}

/** Returns true if the request is allowed (records a hit when under the limit). */
export async function allowRateLimit(
  key: string,
  opts: RateLimitOpts,
): Promise<boolean> {
  return (await consumeRateLimit(key, opts)).allowed;
}

/**
 * Live health probe for the rate-limit backend (no secrets).
 * Admin / ops: surface as `rateLimitBackend` + ok flag.
 */
export async function probeRateLimitBackend(): Promise<RateLimitBackendProbe> {
  const required = isRateLimitRedisRequired();
  const configured = Boolean(redisUrl());

  if (!configured) {
    if (required) {
      warnProdMissingRedis();
      return {
        backend: "unavailable",
        ok: false,
        required,
        configured: false,
      };
    }
    return { backend: "memory", ok: true, required, configured: false };
  }

  const client = await getRedisClient();
  if (client?.isOpen) {
    try {
      await client.ping();
      return { backend: "redis", ok: true, required, configured: true };
    } catch (err) {
      markRedisUnavailable(err, "redis ping failed");
    }
  }

  if (required) {
    return {
      backend: "unavailable",
      ok: false,
      required,
      configured: true,
    };
  }

  // Non-prod: Redis configured but down → memory fallback still OK.
  return { backend: "memory", ok: true, required, configured: true };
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

/** Test helper — clears memory buckets. Not for production request paths. */
export function resetRateLimitStoreForTests(): void {
  buckets.clear();
  pruneCounter = 0;
  redisDisabledUntil = 0;
  redisWarned = false;
  prodMissingRedisWarned = false;
  redisInit = null;
  // Do not quit a live redis client mid-process; tests use memory only.
}

/** Login: all password / 2FA posts per IP. */
export const LOGIN_IP_RATE = { max: 25, windowMs: 15 * 60 * 1000 } as const;

/** Login: failed password attempts per account (or typed login). */
export const LOGIN_ACCOUNT_FAIL_RATE = { max: 10, windowMs: 15 * 60 * 1000 } as const;

/**
 * OTP registration send — per source IP. Tighter than the per-email cooldown
 * so one address can't burn SMTP quota by spreading requests across many
 * different (existing or made-up) emails. (AUDIT-PLAN D6)
 */
export const OTP_SEND_IP_RATE = { max: 8, windowMs: 15 * 60 * 1000 } as const;

/**
 * OTP registration send — per /24 (IPv4) or /64 (IPv6) subnet via
 * {@link subnetForIp}. Looser than the per-IP cap; catches abuse spread
 * across nearby addresses in the same block (office NAT, VPN, botnet).
 * (AUDIT-PLAN D6)
 */
export const OTP_SEND_SUBNET_RATE = { max: 24, windowMs: 15 * 60 * 1000 } as const;

/**
 * OTP registration send — global SMTP-queue guard, independent of IP/email.
 * Caps total attempted sends (real registration codes *and* the "already
 * registered" notice) so the response stays identical for existing vs
 * missing emails even under heavy load, and the mailbox never gets flooded
 * beyond a coarse hourly-ish budget. (AUDIT-PLAN D6)
 */
export const OTP_SEND_SMTP_QUEUE_RATE = { max: 150, windowMs: 10 * 60 * 1000 } as const;

