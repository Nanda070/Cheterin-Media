import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { roomMembers } from "@/lib/db/schema";
import {
  allowRateLimit,
  clientIpFromHeaders,
  rateLimitKey,
} from "@/lib/http/rate-limit";
import { normalizeRoomNickname } from "@/lib/room/mute";

const TOKEN_VERSION = "v1";
const MEMBER_TTL_SEC = 7 * 24 * 60 * 60;
const COOKIE_PREFIX = "chetmedia_rm_";

const CHAT_WINDOW_MS = 60_000;
const CHAT_MAX = 40;
const SSE_WINDOW_MS = 60_000;
const SSE_MAX = 120;
const JOIN_WINDOW_MS = 10 * 60_000;
const JOIN_MAX = 40;

let cachedSecret: Buffer | null = null;

function memberSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const configured = (
    process.env.ROOM_MEMBER_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.OAUTH_STATE_SECRET ||
    ""
  ).trim();
  if (!configured) {
    // B8: random secret → member tokens die on every restart / differ per process.
    console.warn(
      "[rooms] ROOM_MEMBER_SECRET/AUTH_SECRET not set: using a random secret, member tokens will not survive restarts",
    );
  }
  cachedSecret = configured ? Buffer.from(configured, "utf8") : randomBytes(32);
  return cachedSecret;
}

function signPayload(payload: string): string {
  return createHmac("sha256", memberSecret()).update(payload).digest("base64url");
}

export function roomMemberCookieName(code: string): string {
  return `${COOKIE_PREFIX}${String(code || "").toUpperCase()}`;
}

export type RoomMemberClaims = {
  roomId: string;
  memberId: string;
  nickname: string;
  userId: string | null;
  exp: number;
};

export function mintRoomMemberToken(opts: {
  roomId: string;
  memberId: string;
  nickname: string;
  userId?: string | null;
  nowSec?: number;
  ttlSec?: number;
}): string {
  const nick = normalizeRoomNickname(opts.nickname) || "gost";
  const nickB64 = Buffer.from(nick, "utf8").toString("base64url");
  const exp =
    (opts.nowSec ?? Math.floor(Date.now() / 1000)) + (opts.ttlSec ?? MEMBER_TTL_SEC);
  const userId = opts.userId || "";
  const payload = [
    TOKEN_VERSION,
    opts.roomId,
    opts.memberId,
    nickB64,
    userId,
    String(exp),
  ].join("|");
  const sig = signPayload(payload);
  return [
    TOKEN_VERSION,
    opts.roomId,
    opts.memberId,
    nickB64,
    userId || "-",
    String(exp),
    sig,
  ].join(".");
}

export function verifyRoomMemberToken(
  tokenRaw: string | null | undefined,
  expectedRoomId: string,
  nowSec = Math.floor(Date.now() / 1000),
): RoomMemberClaims | null {
  const token = String(tokenRaw || "").trim();
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 7) return null;
  const [ver, roomId, memberId, nickB64, userPart, expStr, sig] = parts;
  if (ver !== TOKEN_VERSION || !roomId || !memberId || !nickB64 || !expStr || !sig) {
    return null;
  }
  if (roomId !== expectedRoomId) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < nowSec) return null;
  const userId = userPart === "-" ? "" : userPart;
  const payload = [TOKEN_VERSION, roomId, memberId, nickB64, userId, String(exp)].join("|");
  const expected = signPayload(payload);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  let nickname: string;
  try {
    nickname = Buffer.from(nickB64, "base64url").toString("utf8") || "gost";
  } catch {
    return null;
  }
  return {
    roomId,
    memberId,
    nickname,
    userId: userId || null,
    exp,
  };
}

/** Upsert join roster row (session user or guest member id). */
export function upsertRoomMember(opts: {
  roomId: string;
  memberId: string;
  nickname: string;
  userId?: string | null;
}): void {
  const now = new Date();
  const nick = (opts.nickname || "Гость").trim().slice(0, 64) || "Гость";
  const db = getDb();
  const existing = db
    .select()
    .from(roomMembers)
    .where(
      and(eq(roomMembers.roomId, opts.roomId), eq(roomMembers.memberId, opts.memberId)),
    )
    .get();
  if (existing) {
    db.update(roomMembers)
      .set({
        nickname: nick,
        userId: opts.userId ?? existing.userId,
        lastSeenAt: now,
      })
      .where(eq(roomMembers.id, existing.id))
      .run();
    return;
  }
  db.insert(roomMembers)
    .values({
      id: crypto.randomUUID(),
      roomId: opts.roomId,
      memberId: opts.memberId,
      userId: opts.userId ?? null,
      nickname: nick,
      joinedAt: now,
      lastSeenAt: now,
    })
    .run();
}

export function issueRoomMembership(opts: {
  roomId: string;
  nickname: string;
  userId?: string | null;
  /** Reuse stable member id when refreshing (e.g. host create). */
  memberId?: string;
}): { memberId: string; nickname: string; memberToken: string } {
  const nickname = (opts.nickname || "Гость").trim().slice(0, 64) || "Гость";
  const memberId =
    opts.memberId ||
    (opts.userId ? `u:${opts.userId}` : `g:${crypto.randomUUID().replace(/-/g, "")}`);
  upsertRoomMember({
    roomId: opts.roomId,
    memberId,
    nickname,
    userId: opts.userId ?? null,
  });
  const memberToken = mintRoomMemberToken({
    roomId: opts.roomId,
    memberId,
    nickname,
    userId: opts.userId ?? null,
  });
  return { memberId, nickname, memberToken };
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

/** Prefer explicit header / body token, then HttpOnly join cookie. */
export function memberTokenFromRequest(
  req: Request,
  roomCode: string,
  bodyToken?: string | null,
): string | null {
  const header = req.headers.get("x-room-member-token")?.trim();
  if (header) return header;
  if (bodyToken?.trim()) return bodyToken.trim();
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  return cookies[roomMemberCookieName(roomCode)] || null;
}

export function roomMemberCookieOptions(maxAge = MEMBER_TTL_SEC) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function rateLimitRoomChat(ip: string): Promise<boolean> {
  return allowRateLimit(rateLimitKey("room", "chat", ip || "unknown"), {
    max: CHAT_MAX,
    windowMs: CHAT_WINDOW_MS,
  });
}

export async function rateLimitRoomSse(ip: string): Promise<boolean> {
  return allowRateLimit(rateLimitKey("room", "sse", ip || "unknown"), {
    max: SSE_MAX,
    windowMs: SSE_WINDOW_MS,
  });
}

export async function rateLimitRoomJoin(ip: string): Promise<boolean> {
  return allowRateLimit(rateLimitKey("room", "join", ip || "unknown"), {
    max: JOIN_MAX,
    windowMs: JOIN_WINDOW_MS,
  });
}

export function roomClientIp(req: Request): string {
  return clientIpFromHeaders(req);
}

/** @internal test helper — clear process-local secret between checks. */
export function __resetRoomMemberSecretForTests(): void {
  cachedSecret = null;
}
