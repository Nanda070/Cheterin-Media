/**
 * Runnable unit smoke for the in-memory rate limiter (no server required).
 * CI: `npm run smoke --prefix apps/web`
 */
import {
  allowRateLimit,
  consumeRateLimit,
  inspectRateLimit,
  rateLimitHeaders,
  rateLimitKey,
  resetRateLimitStoreForTests,
} from "../src/lib/http/rate-limit";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function main() {
  resetRateLimitStoreForTests();

  const key = rateLimitKey("smoke", "unit", String(Date.now()));
  assert(key.startsWith("smoke:unit:"), `bad key: ${key}`);

  const opts = { max: 3, windowMs: 60_000 };

  assert(allowRateLimit(key, opts), "hit 1 should allow");
  assert(allowRateLimit(key, opts), "hit 2 should allow");
  assert(allowRateLimit(key, opts), "hit 3 should allow");
  assert(!allowRateLimit(key, opts), "hit 4 should deny");

  const denied = inspectRateLimit(key, opts);
  assert(!denied.allowed, "inspect should show denied");
  assert(denied.remaining === 0, "remaining should be 0");
  assert(denied.retryAfterSec >= 1, "retryAfterSec should be >= 1");

  const headers = rateLimitHeaders(denied);
  assert(headers["Retry-After"], "Retry-After missing");
  assert(headers["X-RateLimit-Limit"] === "3", "X-RateLimit-Limit wrong");
  assert(headers["X-RateLimit-Remaining"] === "0", "X-RateLimit-Remaining wrong");
  assert(headers["X-RateLimit-Reset"], "X-RateLimit-Reset missing");

  const other = rateLimitKey("smoke", "other");
  const consumed = consumeRateLimit(other, { max: 1, windowMs: 60_000 });
  assert(consumed.allowed && consumed.remaining === 0, "consume should leave 0 remaining");
  assert(!consumeRateLimit(other, { max: 1, windowMs: 60_000 }).allowed, "second consume deny");

  console.log("smoke-rate-limit: ok");
}

main();
