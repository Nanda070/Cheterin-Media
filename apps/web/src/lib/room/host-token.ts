import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Guest-room host proof (Phase A2a).
 * HttpOnly cookie issued on POST create; PATCH/invite require it.
 * Client-supplied hostName is display-only and never grants host.
 */

export const ROOM_HOST_COOKIE_PREFIX = "chetmedia_room_host_";
export const ROOM_HOST_TOKEN_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7d

const TOKEN_VERSION = "v1";

let cachedSecret: Buffer | null = null;

function hostTokenSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const configured = (
    process.env.ROOM_HOST_TOKEN_SECRET ||
    process.env.AUTH_SECRET ||
    ""
  ).trim();
  if (!configured) {
    console.warn(
      "[rooms] ROOM_HOST_TOKEN_SECRET/AUTH_SECRET not set: using a random secret, guest host cookies will not survive restarts",
    );
  }
  cachedSecret = configured ? Buffer.from(configured, "utf8") : randomBytes(32);
  return cachedSecret;
}

export function roomHostCookieName(code: string): string {
  const safe = String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);
  return `${ROOM_HOST_COOKIE_PREFIX}${safe || "X"}`;
}

export type RoomHostCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

export function roomHostCookieOptions(
  maxAge: number = ROOM_HOST_TOKEN_MAX_AGE_SEC,
): RoomHostCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.SITE_URL?.trim().toLowerCase().startsWith("https://") === true,
    path: "/",
    maxAge,
  };
}

function sign(parts: { roomId: string; code: string; issuedAt: number }): string {
  const payload = [
    TOKEN_VERSION,
    parts.roomId,
    parts.code.toUpperCase(),
    String(parts.issuedAt),
  ].join("|");
  return createHmac("sha256", hostTokenSecret()).update(payload).digest("base64url");
}

/** Opaque host proof bound to room id + code. */
export function mintRoomHostToken(opts: {
  roomId: string;
  code: string;
  now?: number;
}): string {
  const issuedAt = Math.floor((opts.now ?? Date.now()) / 1000);
  const code = opts.code.toUpperCase();
  const sig = sign({ roomId: opts.roomId, code, issuedAt });
  return [TOKEN_VERSION, opts.roomId, code, String(issuedAt), sig].join(".");
}

export function parseRoomHostToken(raw: string | null | undefined): {
  roomId: string;
  code: string;
  issuedAt: number;
  sig: string;
} | null {
  if (!raw || typeof raw !== "string") return null;
  const parts = raw.split(".");
  if (parts.length !== 5) return null;
  const [ver, roomId, code, ts, sig] = parts;
  if (ver !== TOKEN_VERSION || !roomId || !code || !sig) return null;
  const issuedAt = Number(ts);
  if (!Number.isFinite(issuedAt) || issuedAt <= 0) return null;
  return { roomId, code: code.toUpperCase(), issuedAt, sig };
}

export function verifyRoomHostToken(
  raw: string | null | undefined,
  expect: { roomId: string; code: string; now?: number; maxAgeSec?: number },
): boolean {
  const parsed = parseRoomHostToken(raw);
  if (!parsed) return false;
  if (parsed.roomId !== expect.roomId) return false;
  if (parsed.code !== expect.code.toUpperCase()) return false;

  const maxAge = expect.maxAgeSec ?? ROOM_HOST_TOKEN_MAX_AGE_SEC;
  const now = Math.floor((expect.now ?? Date.now()) / 1000);
  if (now - parsed.issuedAt > maxAge || parsed.issuedAt > now + 60) return false;

  const expectedSig = sign({
    roomId: parsed.roomId,
    code: parsed.code,
    issuedAt: parsed.issuedAt,
  });
  try {
    const a = Buffer.from(parsed.sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
