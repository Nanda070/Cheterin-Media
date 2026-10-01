/**
 * Runnable unit smoke for the rate limiter (no server / no Redis required).
 * CI: `npm run smoke --prefix apps/web`
 *
 * Covers D12: prod Redis-required (fail-closed), memory only non-prod,
 * rateLimitBackend probe, careful XFF trust, stable headers.
 */
import {
  OTP_SEND_IP_RATE,
  OTP_SEND_SMTP_QUEUE_RATE,
  OTP_SEND_SUBNET_RATE,
  allowRateLimit,
  clientIpFromHeaderList,
  consumeRateLimit,
  consumeRateLimitMemory,
  inspectRateLimitMemory,
  isRateLimitRedisRequired,
  probeRateLimitBackend,
  rateLimitBackendConfigured,
  rateLimitHeaders,
  rateLimitKey,
  rateLimitTrustsForwarded,
  resetRateLimitStoreForTests,
  subnetForIp,
} from "../src/lib/http/rate-limit";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function headersOf(entries: Record<string, string>): {
  get(name: string): string | null;
} {
  const lower = new Map(
    Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    get(name: string) {
      return lower.get(name.toLowerCase()) ?? null;
    },
  };
}

async function withEnv(
  patch: Record<string, string | undefined>,
  fn: () => void | Promise<void>,
): Promise<void> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(patch)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function main() {
  resetRateLimitStoreForTests();

  // --- Baseline: non-prod without REDIS_URL → memory ---
  await withEnv(
    { NODE_ENV: "test", REDIS_URL: undefined, RATE_LIMIT_TRUST_FORWARDED: undefined },
    async () => {
      resetRateLimitStoreForTests();
      assert(!isRateLimitRedisRequired(), "redis not required outside production");
      assert(
        rateLimitBackendConfigured() === "memory",
        "expected memory when REDIS_URL unset outside prod",
      );

      const probe = await probeRateLimitBackend();
      assert(probe.backend === "memory", "probe: memory backend");
      assert(probe.ok === true, "probe: memory ok");
      assert(probe.required === false, "probe: not required");
      assert(probe.configured === false, "probe: not configured");
    },
  );

  // --- D12: production without REDIS_URL → fail-closed + unhealthy probe ---
  await withEnv(
    { NODE_ENV: "production", REDIS_URL: undefined },
    async () => {
      resetRateLimitStoreForTests();
      assert(isRateLimitRedisRequired(), "redis required in production");
      assert(
        rateLimitBackendConfigured() === "redis",
        "prod without URL still expects redis backend",
      );

      const probe = await probeRateLimitBackend();
      assert(probe.backend === "unavailable", "prod probe: unavailable");
      assert(probe.ok === false, "prod probe: not ok");
      assert(probe.required === true, "prod probe: required");
      assert(probe.configured === false, "prod probe: REDIS_URL unset");

      const key = rateLimitKey("smoke", "prod-fail-closed", String(Date.now()));
      const denied = await consumeRateLimit(key, { max: 10, windowMs: 60_000 });
      assert(!denied.allowed, "prod without Redis must fail-closed (deny)");
      assert(denied.remaining === 0, "fail-closed remaining 0");
      assert(denied.retryAfterSec >= 1, "fail-closed Retry-After");

      const headers = rateLimitHeaders(denied);
      assert(headers["Retry-After"], "fail-closed headers include Retry-After");
      assert(headers["X-RateLimit-Limit"] === "10", "headers Limit stable");
      assert(headers["X-RateLimit-Remaining"] === "0", "headers Remaining stable");
      assert(headers["X-RateLimit-Reset"], "headers Reset present");
    },
  );

  // Restore non-prod for the rest of the smoke (memory path).
  await withEnv(
    { NODE_ENV: "test", REDIS_URL: undefined, RATE_LIMIT_TRUST_FORWARDED: undefined },
    async () => {
      resetRateLimitStoreForTests();

      const key = rateLimitKey("smoke", "unit", String(Date.now()));
      assert(key.startsWith("smoke:unit:"), `bad key: ${key}`);

      const opts = { max: 3, windowMs: 60_000 };

      // Sync memory path (unit smoke; no Redis).
      assert(consumeRateLimitMemory(key, opts).allowed, "hit 1 should allow");
      assert(consumeRateLimitMemory(key, opts).allowed, "hit 2 should allow");
      assert(consumeRateLimitMemory(key, opts).allowed, "hit 3 should allow");
      assert(!consumeRateLimitMemory(key, opts).allowed, "hit 4 should deny");

      const denied = inspectRateLimitMemory(key, opts);
      assert(!denied.allowed, "inspect should show denied");
      assert(denied.remaining === 0, "remaining should be 0");
      assert(denied.retryAfterSec >= 1, "retryAfterSec should be >= 1");

      const headers = rateLimitHeaders(denied);
      assert(headers["Retry-After"], "Retry-After missing");
      assert(headers["X-RateLimit-Limit"] === "3", "X-RateLimit-Limit wrong");
      assert(
        headers["X-RateLimit-Remaining"] === "0",
        "X-RateLimit-Remaining wrong",
      );
      assert(headers["X-RateLimit-Reset"], "X-RateLimit-Reset missing");

      // Async API uses memory when REDIS_URL is unset (non-prod).
      const other = rateLimitKey("smoke", "async", String(Date.now()));
      assert(
        await allowRateLimit(other, { max: 1, windowMs: 60_000 }),
        "async allow",
      );
      assert(
        !(await allowRateLimit(other, { max: 1, windowMs: 60_000 })),
        "async deny",
      );

      const consumed = await consumeRateLimit(rateLimitKey("smoke", "consume"), {
        max: 1,
        windowMs: 60_000,
      });
      assert(
        consumed.allowed && consumed.remaining === 0,
        "consume should leave 0 remaining",
      );

      // --- D12: careful XFF trust ---
      assert(
        !rateLimitTrustsForwarded(),
        "forwarded headers untrusted by default",
      );
      assert(
        clientIpFromHeaderList(
          headersOf({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }),
        ) === "unknown",
        "XFF ignored when trust unset",
      );
      assert(
        clientIpFromHeaderList(headersOf({ "x-real-ip": "203.0.113.9" })) ===
          "unknown",
        "X-Real-IP ignored when trust unset",
      );
      assert(
        clientIpFromHeaderList(
          headersOf({
            "cf-connecting-ip": "198.51.100.7",
            "x-forwarded-for": "203.0.113.9",
          }),
        ) === "198.51.100.7",
        "CF-Connecting-IP always preferred",
      );

      await withEnv({ RATE_LIMIT_TRUST_FORWARDED: "1" }, () => {
        assert(rateLimitTrustsForwarded(), "trust flag enables XFF");
        assert(
          clientIpFromHeaderList(
            headersOf({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }),
          ) === "203.0.113.9",
          "XFF leftmost hop when trusted",
        );
        assert(
          clientIpFromHeaderList(headersOf({ "x-real-ip": "198.51.100.4" })) ===
            "198.51.100.4",
          "X-Real-IP when trusted and no XFF",
        );
      });

      // --- D6: OTP send IP/subnet grouping + rate constants ---

      assert(
        subnetForIp("203.0.113.5") === "203.0.113.0/24",
        "subnetForIp: IPv4 /24 grouping",
      );
      assert(
        subnetForIp("203.0.113.5") === subnetForIp("203.0.113.240"),
        "subnetForIp: IPv4 addresses in same /24 share a key",
      );
      assert(
        subnetForIp("203.0.113.5") !== subnetForIp("203.0.114.5"),
        "subnetForIp: IPv4 addresses in different /24 differ",
      );

      assert(
        subnetForIp("2001:db8::1") === subnetForIp("2001:db8::2"),
        "subnetForIp: IPv6 addresses in same /64 share a key",
      );
      assert(
        subnetForIp("2001:db8::1") !== subnetForIp("2001:db9::1"),
        "subnetForIp: IPv6 addresses in different /64 differ",
      );

      assert(
        subnetForIp("unknown") === "unknown",
        "subnetForIp: unknown passthrough",
      );
      assert(subnetForIp("") === "unknown", "subnetForIp: empty → unknown");
      assert(
        subnetForIp("not-an-ip") === "not-an-ip",
        "subnetForIp: malformed falls back to raw",
      );

      assert(
        OTP_SEND_SUBNET_RATE.max > OTP_SEND_IP_RATE.max,
        "OTP_SEND_SUBNET_RATE should allow more than OTP_SEND_IP_RATE",
      );
      assert(
        OTP_SEND_SMTP_QUEUE_RATE.max > OTP_SEND_SUBNET_RATE.max,
        "OTP_SEND_SMTP_QUEUE_RATE should be the loosest (global) guard",
      );

      // --- Phase C: watch-resolve key shape (shared store / D12 parity) ---
      const resolveKey = rateLimitKey(
        "watch-resolve",
        "ip",
        "198.51.100.7",
      );
      assert(
        resolveKey === "watch-resolve:ip:198.51.100.7",
        "watch-resolve rateLimitKey shape",
      );
      assert(
        (await consumeRateLimit(resolveKey, { max: 2, windowMs: 60_000 })).allowed,
        "watch-resolve key allows under cap",
      );
      assert(
        (await consumeRateLimit(resolveKey, { max: 2, windowMs: 60_000 })).allowed,
        "watch-resolve key hit 2",
      );
      assert(
        !(await consumeRateLimit(resolveKey, { max: 2, windowMs: 60_000 })).allowed,
        "watch-resolve key denies past max",
      );

      const otpIpKey = rateLimitKey(
        "otp-send",
        "ip",
        `10.0.0.${Date.now() % 250}`,
      );
      for (let i = 0; i < OTP_SEND_IP_RATE.max; i += 1) {
        assert(
          (await consumeRateLimit(otpIpKey, OTP_SEND_IP_RATE)).allowed,
          `otp-send ip hit ${i + 1} should allow`,
        );
      }
      const otpIpDenied = await consumeRateLimit(otpIpKey, OTP_SEND_IP_RATE);
      assert(!otpIpDenied.allowed, "otp-send ip should deny past max");
      assert(
        otpIpDenied.retryAfterSec >= 1,
        "otp-send ip retryAfterSec should be >= 1",
      );

      // --- Phase C1: resolve-guard shares D12 IP + Redis path ---
      const {
        RESOLVE_RATE_LIMIT,
        checkResolveRateLimit,
        clientIpFromRequest,
      } = await import("../src/lib/watch/resolve-guard");

      assert(RESOLVE_RATE_LIMIT.max === 80, "RESOLVE_RATE_LIMIT.max");
      assert(
        clientIpFromRequest(
          new Request("https://x.test/", {
            headers: {
              "cf-connecting-ip": "198.51.100.1",
              "x-forwarded-for": "203.0.113.1",
            },
          }),
        ) === "198.51.100.1",
        "resolve clientIpFromRequest prefers CF",
      );
      assert(
        clientIpFromRequest(
          new Request("https://x.test/", {
            headers: { "x-forwarded-for": "203.0.113.1" },
          }),
        ) === "unknown",
        "resolve clientIpFromRequest ignores untrusted XFF",
      );

      const resolveIp = `smoke-resolve-${Date.now()}`;
      assert(
        await checkResolveRateLimit(resolveIp),
        "resolve RL first hit allows (memory)",
      );
    },
  );

  // Prod fail-closed for resolve (same as D12)
  await withEnv(
    { NODE_ENV: "production", REDIS_URL: undefined },
    async () => {
      resetRateLimitStoreForTests();
      const { checkResolveRateLimit } = await import(
        "../src/lib/watch/resolve-guard"
      );
      assert(
        !(await checkResolveRateLimit(`smoke-resolve-prod-${Date.now()}`)),
        "resolve RL fail-closed in prod without Redis",
      );
    },
  );

  // Cooldown reconnect: sticky disable must not last forever
  await withEnv(
    { NODE_ENV: "production", REDIS_URL: "redis://127.0.0.1:6399" },
    async () => {
      const {
        forceRedisUnavailableForTests,
        isRedisReconnectPausedForTests,
        resetRateLimitStoreForTests: reset,
      } = await import("../src/lib/http/rate-limit");
      reset();
      forceRedisUnavailableForTests(40);
      assert(
        isRedisReconnectPausedForTests(),
        "reconnect paused immediately after force-down",
      );
      const denied = await consumeRateLimit(
        rateLimitKey("smoke", "reconnect", String(Date.now())),
        { max: 10, windowMs: 60_000 },
      );
      assert(!denied.allowed, "prod still fail-closed while Redis cooldown active");
      await new Promise((r) => setTimeout(r, 60));
      assert(
        !isRedisReconnectPausedForTests(),
        "reconnect cooldown expires so Redis can be tried again",
      );
    },
  );

  console.log("smoke-rate-limit: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
