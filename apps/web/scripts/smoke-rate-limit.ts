/**
 * Runnable unit smoke for the rate limiter (no server / no Redis required).
 * CI: `npm run smoke --prefix apps/web`
 */
import {
  OTP_SEND_IP_RATE,
  OTP_SEND_SMTP_QUEUE_RATE,
  OTP_SEND_SUBNET_RATE,
  allowRateLimit,
  consumeRateLimit,
  consumeRateLimitMemory,
  inspectRateLimitMemory,
  rateLimitBackendConfigured,
  rateLimitHeaders,
  rateLimitKey,
  resetRateLimitStoreForTests,
  subnetForIp,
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

  // --- D6: OTP send IP/subnet grouping + rate constants (AUDIT-PLAN D6) ---

  // IPv4 groups by /24 — nearby addresses in the same block share a bucket.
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

  // IPv6 groups by /64 (best-effort expansion of "::" compression).
  assert(
    subnetForIp("2001:db8::1") === subnetForIp("2001:db8::2"),
    "subnetForIp: IPv6 addresses in same /64 share a key",
  );
  assert(
    subnetForIp("2001:db8::1") !== subnetForIp("2001:db9::1"),
    "subnetForIp: IPv6 addresses in different /64 differ",
  );

  // Unknown / malformed IP never throws and stays a stable, self-scoped key.
  assert(subnetForIp("unknown") === "unknown", "subnetForIp: unknown passthrough");
  assert(subnetForIp("") === "unknown", "subnetForIp: empty → unknown");
  assert(subnetForIp("not-an-ip") === "not-an-ip", "subnetForIp: malformed falls back to raw");

  // OTP send rate constants: subnet cap must be looser than the per-IP cap
  // (catches spread abuse) but the SMTP-queue guard must be the loosest —
  // it's a coarse global backstop, not a per-source limit.
  assert(
    OTP_SEND_SUBNET_RATE.max > OTP_SEND_IP_RATE.max,
    "OTP_SEND_SUBNET_RATE should allow more than OTP_SEND_IP_RATE",
  );
  assert(
    OTP_SEND_SMTP_QUEUE_RATE.max > OTP_SEND_SUBNET_RATE.max,
    "OTP_SEND_SMTP_QUEUE_RATE should be the loosest (global) guard",
  );

  // Exercise the actual OTP send IP limiter end-to-end (memory backend).
  const otpIpKey = rateLimitKey("otp-send", "ip", `10.0.0.${Date.now() % 250}`);
  for (let i = 0; i < OTP_SEND_IP_RATE.max; i += 1) {
    assert(
      (await consumeRateLimit(otpIpKey, OTP_SEND_IP_RATE)).allowed,
      `otp-send ip hit ${i + 1} should allow`,
    );
  }
  const otpIpDenied = await consumeRateLimit(otpIpKey, OTP_SEND_IP_RATE);
  assert(!otpIpDenied.allowed, "otp-send ip should deny past max");
  assert(otpIpDenied.retryAfterSec >= 1, "otp-send ip retryAfterSec should be >= 1");

  console.log("smoke-rate-limit: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
