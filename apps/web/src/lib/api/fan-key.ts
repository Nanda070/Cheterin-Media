/**
 * Fan API key extraction + verification (AUDIT-PLAN D11).
 * Header-only — never read `?key=` (leaks into access logs / Referer / history).
 */
import { createHash, timingSafeEqual } from "node:crypto";

export function fanApiKeyFromRequest(req: Request): string {
  return req.headers.get("x-api-key")?.trim() || "";
}

/** Fan keys are issued as `cm_` + 48 hex chars. */
export function isFanApiKeyShape(key: string): boolean {
  return /^cm_[0-9a-f]{48}$/.test(key);
}

export function hashFanApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function fanKeyHashesEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export type FanKeyRow = {
  keyHash: string;
  revokedAt: Date | null;
  expiresAt: Date | null;
};

export type FanKeyState = "ok" | "revoked" | "expired";

export function fanKeyState(row: FanKeyRow, now = new Date()): FanKeyState {
  if (row.revokedAt) return "revoked";
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return "expired";
  return "ok";
}
