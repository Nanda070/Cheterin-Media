/**
 * Runnable unit smoke for the rate limiter (no server / no Redis required).
 * CI: `npm run smoke --prefix apps/web`
 */
import {
  allowRateLimit,
  consumeRateLimit,
  consumeRateLimitMemory,
  inspectRateLimitMemory,
  rateLimitBackendConfigured,
  rateLimitHeaders,
  rateLimitKey,
  resetRateLimitStoreForTests,
} from "../src/lib/http/rate-limit";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  resetRateLimitStoreForTests();

  // Without REDIS_URL, backend stays memory (boot-safe).
  assert(
    rateLimitBackendConfigured() === "memory" ||
      rateLimitBackendConfigured() === "redis",
    "backend must be memory|redis",
  );
  if (!process.env.REDIS_URL?.trim()) {
    assert(
      rateLimitBackendConfigured() === "memory",
      "expected memory when REDIS_URL unset",
    );
  }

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
  assert(headers["X-RateLimit-Remaining"] === "0", "X-RateLimit-Remaining wrong");
  assert(headers["X-RateLimit-Reset"], "X-RateLimit-Reset missing");

  // Async API falls back to memory when REDIS_URL is unset.
  const other = rateLimitKey("smoke", "async", String(Date.now()));
  assert(await allowRateLimit(other, { max: 1, windowMs: 60_000 }), "async allow");
  assert(!(await allowRateLimit(other, { max: 1, windowMs: 60_000 })), "async deny");

  const consumed = await consumeRateLimit(rateLimitKey("smoke", "consume"), {
    max: 1,
    windowMs: 60_000,
  });
  assert(consumed.allowed && consumed.remaining === 0, "consume should leave 0 remaining");

  console.log("smoke-rate-limit: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
