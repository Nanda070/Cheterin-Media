import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { parseCookieHeader } from "@/lib/room/membership";

const TOKEN_VERSION = "v1";
const GUEST_TTL_SEC = 30 * 24 * 60 * 60;
export const DROP_GUEST_COOKIE = "chetmedia_drop_g";

let cachedSecret: Buffer | null = null;

function guestSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const configured = (
    process.env.ROOM_MEMBER_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.OAUTH_STATE_SECRET ||
    ""
  ).trim();
  cachedSecret = configured ? Buffer.from(configured, "utf8") : randomBytes(32);
  return cachedSecret;
}

function sign(payload: string): string {
  return createHmac("sha256", guestSecret()).update(`drop-guest|${payload}`).digest("base64url");
}

export function mintDropGuestToken(opts?: { guestId?: string; nowSec?: number }): {
  guestId: string;
  token: string;
} {
  const guestId = opts?.guestId || crypto.randomUUID().replace(/-/g, "");
  const exp = (opts?.nowSec ?? Math.floor(Date.now() / 1000)) + GUEST_TTL_SEC;
  const payload = [TOKEN_VERSION, guestId, String(exp)].join("|");
  return { guestId, token: [TOKEN_VERSION, guestId, String(exp), sign(payload)].join(".") };
}

/** Returns the guest id when the token is genuine and unexpired. */
export function verifyDropGuestToken(
  tokenRaw: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): string | null {
  const parts = String(tokenRaw || "").trim().split(".");
  if (parts.length !== 4) return null;
  const [ver, guestId, expStr, sig] = parts;
  if (ver !== TOKEN_VERSION || !guestId || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < nowSec) return null;
  const expected = sign([ver, guestId, expStr].join("|"));
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return guestId;
}

export function dropGuestIdFromRequest(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  return verifyDropGuestToken(cookies[DROP_GUEST_COOKIE]);
}

export function dropGuestCookieOptions() {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_TTL_SEC,
  };
}

/** Guest display name: client nick is cosmetic only and always carries a guest suffix. */
export function guestDisplayName(nick: string | undefined | null): string {
  const clean = String(nick || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return `${clean || "Гость"} (гость)`;
}

/** @internal test helper */
export function __resetDropGuestSecretForTests(): void {
  cachedSecret = null;
}
