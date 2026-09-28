import { createHash, timingSafeEqual } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

/** Parental PIN: 4–8 digits. Empty string means "clear / disable". */
export function isValidParentalPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

/**
 * Legacy stored form: unsalted SHA-256 hex (64 chars). New hashes are bcrypt
 * (via {@link hashPassword}) and start with `$2`.
 */
export function isLegacyParentalPinHash(stored: string): boolean {
  return /^[a-f0-9]{64}$/i.test(stored);
}

/** Slow hash for a new parental PIN (bcrypt, same cost as account passwords). */
export async function hashParentalPin(pin: string): Promise<string> {
  if (!isValidParentalPinFormat(pin)) {
    throw new Error("invalid_parental_pin");
  }
  return hashPassword(pin);
}

function verifyLegacySha256Pin(pin: string, storedHex: string): boolean {
  const got = Buffer.from(createHash("sha256").update(pin, "utf8").digest("hex"), "utf8");
  const expected = Buffer.from(storedHex.toLowerCase(), "utf8");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/**
 * Verify a PIN against a stored hash. Accepts bcrypt (current) and legacy
 * unsalted SHA-256 hex so existing rows keep working until the user resets
 * the PIN (which re-hashes with bcrypt).
 */
export async function verifyParentalPin(
  pin: string,
  stored: string | null | undefined,
): Promise<boolean> {
  if (!stored || !isValidParentalPinFormat(pin)) return false;
  if (isLegacyParentalPinHash(stored)) {
    return verifyLegacySha256Pin(pin, stored);
  }
  return verifyPassword(pin, stored);
}
