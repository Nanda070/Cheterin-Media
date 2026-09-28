/**
 * Invariant checks for Telegram webhook secret compare (Phase I1):
 *   - SHA-256 → fixed 32-byte buffers + timingSafeEqual
 *   - match / mismatch / empty / null
 *   - webhook route uses helper (no raw `!==` on secret)
 *
 * Usage (from apps/web): npx tsx scripts/check-telegram-webhook-secret.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { telegramWebhookSecretMatches } from "../src/lib/auth/telegram-webhook-secret";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const secret = "tg-webhook-secret-example-value";

assert(telegramWebhookSecretMatches(secret, secret), "exact match accepted");
assert(
  !telegramWebhookSecretMatches(secret + "x", secret),
  "different secret rejected",
);
assert(!telegramWebhookSecretMatches("", secret), "empty received rejected");
assert(!telegramWebhookSecretMatches(secret, ""), "empty expected rejected");
assert(!telegramWebhookSecretMatches(null, secret), "null received rejected");
assert(!telegramWebhookSecretMatches(secret, null), "null expected rejected");
assert(
  !telegramWebhookSecretMatches(undefined, secret),
  "undefined received rejected",
);
assert(
  !telegramWebhookSecretMatches(secret, undefined),
  "undefined expected rejected",
);
assert(
  !telegramWebhookSecretMatches("short", "loooooong"),
  "length mismatch rejected (still constant-time via digests)",
);

const helperPath = join(
  __dirname,
  "..",
  "src",
  "lib",
  "auth",
  "telegram-webhook-secret.ts",
);
const routePath = join(
  __dirname,
  "..",
  "src",
  "app",
  "api",
  "telegram",
  "webhook",
  "route.ts",
);

assert(existsSync(helperPath), "telegram-webhook-secret helper exists");
assert(existsSync(routePath), "telegram webhook route exists");

const helperSrc = readFileSync(helperPath, "utf8");
assert(helperSrc.includes("timingSafeEqual"), "helper uses timingSafeEqual");
assert(helperSrc.includes('createHash("sha256")'), "helper digests to fixed length");

const routeSrc = readFileSync(routePath, "utf8");
assert(
  routeSrc.includes("telegramWebhookSecretMatches"),
  "webhook route calls telegramWebhookSecretMatches",
);
assert(
  !/got\s*!==\s*expected/.test(routeSrc) &&
    !/expected\s*!==\s*got/.test(routeSrc),
  "webhook route does not use raw !== on secret",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall telegram-webhook-secret checks passed");
