import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time Bearer compare for `/api/jobs/cron`.
 *
 * Digests both sides with SHA-256 so `timingSafeEqual` always sees fixed
 * 32-byte buffers (same pattern as Telegram webhook secret).
 */
export function cronBearerAuthorized(
  authorizationHeader: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!secret) return false;
  const expected = `Bearer ${secret}`;
  const received = authorizationHeader ?? "";
  const a = createHash("sha256").update(received, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Read `CRON_SECRET` and check the request Authorization header. */
export function isCronRequestAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  return cronBearerAuthorized(req.headers.get("authorization"), secret);
}
