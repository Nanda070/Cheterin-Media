import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { roomInvites, rooms } from "@/lib/db/schema";
import { allowRateLimit } from "@/lib/http/rate-limit";

const INVITE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const DEFAULT_MAX_USES = 5;
const GUESS_WINDOW_MS = 10 * 60 * 1000;
const MAX_GUESSES_PER_IP = 30;
const CREATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_CREATES_PER_KEY = 20;

function makeInviteCode() {
  // 8 chars, no ambiguous 0/O/1/I
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export async function rateLimitInviteGuess(ip: string): Promise<boolean> {
  return allowRateLimit(`invite:guess:${ip || "unknown"}`, {
    max: MAX_GUESSES_PER_IP,
    windowMs: GUESS_WINDOW_MS,
  });
}

/** Limit invite minting per host user or IP. */
export async function rateLimitInviteCreate(key: string): Promise<boolean> {
  return allowRateLimit(`invite:create:${key || "unknown"}`, {
    max: MAX_CREATES_PER_KEY,
    windowMs: CREATE_WINDOW_MS,
  });
}

export function createRoomInvite(opts: {
  roomId: string;
  createdBy?: string | null;
  maxUses?: number;
  ttlMs?: number;
}) {
  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.id, opts.roomId)).get();
  if (!room) return null;

  const now = new Date();
  const id = crypto.randomUUID();
  let code = makeInviteCode();
  for (let i = 0; i < 5; i++) {
    const clash = db.select().from(roomInvites).where(eq(roomInvites.code, code)).get();
    if (!clash) break;
    code = makeInviteCode();
  }

  const maxUses = Math.min(Math.max(opts.maxUses ?? DEFAULT_MAX_USES, 1), 50);
  const expiresAt = new Date(now.getTime() + (opts.ttlMs ?? INVITE_TTL_MS));

  db.insert(roomInvites)
    .values({
      id,
      roomId: room.id,
      code,
      createdBy: opts.createdBy ?? null,
      maxUses,
      useCount: 0,
      expiresAt,
      createdAt: now,
    })
    .run();

  return {
    id,
    code,
    roomCode: room.code,
    maxUses,
    expiresAt: expiresAt.toISOString(),
  };
}

export type RedeemResult =
  | { ok: true; roomCode: string; title: string }
  | { ok: false; error: string; status: number; message?: string };

/** Redeem a short-lived invite; increments use_count. */
export function redeemRoomInvite(codeRaw: string): RedeemResult {
  const code = codeRaw.trim().toUpperCase();
  if (!code || code.length < 4) {
    return { ok: false, error: "bad_code", status: 400, message: "Неверный код" };
  }

  const db = getDb();
  const now = new Date();
  const invite = db
    .select()
    .from(roomInvites)
    .where(and(eq(roomInvites.code, code), gt(roomInvites.expiresAt, now)))
    .get();

  if (!invite) {
    return {
      ok: false,
      error: "invalid_or_expired",
      status: 404,
      message: "Код недействителен или истёк",
    };
  }

  if (invite.useCount >= invite.maxUses) {
    return {
      ok: false,
      error: "exhausted",
      status: 410,
      message: "Код уже использован",
    };
  }

  const room = db.select().from(rooms).where(eq(rooms.id, invite.roomId)).get();
  if (!room) {
    return { ok: false, error: "room_gone", status: 404, message: "Комната удалена" };
  }

  // Atomic consume: only bump if still under max_uses (closes TOCTOU races).
  const consumed = db
    .update(roomInvites)
    .set({ useCount: sql`${roomInvites.useCount} + 1` })
    .where(
      and(
        eq(roomInvites.id, invite.id),
        lt(roomInvites.useCount, invite.maxUses),
        gt(roomInvites.expiresAt, now),
      ),
    )
    .run();

  if (!consumed.changes) {
    return {
      ok: false,
      error: "exhausted",
      status: 410,
      message: "Код уже использован",
    };
  }

  return { ok: true, roomCode: room.code, title: room.title };
}
