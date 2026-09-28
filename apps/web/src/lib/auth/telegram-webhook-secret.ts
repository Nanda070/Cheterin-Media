import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time compare for Telegram `X-Telegram-Bot-Api-Secret-Token`.
 *
 * Both sides are SHA-256 digested first so `timingSafeEqual` always runs on
 * fixed-length 32-byte buffers (avoids early-exit on length mismatch and
 * length-oracle timing from a raw string/`!==` compare).
 */
export function telegramWebhookSecretMatches(
  received: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected || !received) return false;
  const a = createHash("sha256").update(received, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return a.length === b.length && timingSafeEqual(a, b);
}
