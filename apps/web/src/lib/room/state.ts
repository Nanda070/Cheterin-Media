import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  roomMembers,
  roomMessages,
  roomMutes,
  roomQueue,
  roomReactions,
  rooms,
} from "@/lib/db/schema";
import { notifyRoom } from "@/lib/room/bus";

export type RoomRow = typeof rooms.$inferSelect;

/** Host heartbeat older than this → guests see «хост офлайн» (C5). */
export const HOST_OFFLINE_MS = 20_000;
/** Hard ceiling for a synced position (B7). */
export const ROOM_MAX_POSITION_SEC = 6 * 60 * 60;
const MESSAGE_LIMIT = 80;
const REACTION_WINDOW_MS = 30_000;
const ROSTER_LIMIT = 60;

/** Anchored playback state — clients extrapolate from `anchorMs` (stage 1). */
export type RoomSyncState = {
  slug: string;
  episode: number;
  provider: string | null;
  voice: string | null;
  playing: boolean;
  positionSec: number;
  rate: number;
  anchorMs: number;
  syncRevision: number;
  chatRevision: number;
  serverNow: number;
  hostSeenAtMs: number | null;
  hostOnline: boolean;
};

export function roomAnchorMs(room: RoomRow): number {
  return room.syncAtMs ?? room.updatedAt.getTime();
}

export function roomSyncState(room: RoomRow, nowMs = Date.now()): RoomSyncState {
  return {
    slug: room.slug,
    episode: room.episode,
    provider: room.provider ?? null,
    voice: room.voice ?? null,
    playing: room.playing,
    positionSec: room.currentTime,
    rate: room.rate || 1,
    anchorMs: roomAnchorMs(room),
    syncRevision: room.syncRevision,
    chatRevision: room.chatRevision,
    serverNow: nowMs,
    hostSeenAtMs: room.hostSeenAtMs ?? null,
    hostOnline: isHostOnline(room, nowMs),
  };
}

export function isHostOnline(room: RoomRow, nowMs = Date.now()): boolean {
  return room.hostSeenAtMs != null && nowMs - room.hostSeenAtMs < HOST_OFFLINE_MS;
}

/** Server-side expected position right now (used by catch_up / heartbeat). */
export function roomPositionNow(room: RoomRow, nowMs = Date.now()): number {
  if (!room.playing) return room.currentTime;
  const elapsed = Math.max(0, nowMs - roomAnchorMs(room)) / 1000;
  return Math.min(ROOM_MAX_POSITION_SEC, room.currentTime + elapsed * (room.rate || 1));
}

/** Public room payload — no host secrets (A3). */
export function publicRoom(room: RoomRow) {
  return {
    id: room.id,
    code: room.code,
    hostId: room.hostId,
    hostName: room.hostName,
    slug: room.slug,
    title: room.title,
    shikimoriId: room.shikimoriId,
    episode: room.episode,
    playing: room.playing,
    currentTime: room.currentTime,
    syncRevision: room.syncRevision,
    chatRevision: room.chatRevision,
    provider: room.provider ?? null,
    voice: room.voice ?? null,
    rate: room.rate || 1,
    cinemaMode: room.cinemaMode,
    lastViewerCount: room.lastViewerCount,
    killReason: room.killReason,
    isClub: room.isClub,
    clubFranchise: room.clubFranchise,
    clubSchedule: room.clubSchedule,
    clubListed: room.clubListed,
    visibility: room.visibility,
    rolesJson: room.rolesJson,
    silentChat: room.silentChat,
    queueOpen: room.queueOpen,
    updatedAt: room.updatedAt,
    createdAt: room.createdAt,
  };
}

/**
 * Social part of a room snapshot. Messages are the newest 80 read with
 * ORDER BY … DESC LIMIT (B2), returned oldest-first for display.
 */
export function roomSocialSnapshot(roomId: string, nowMs = Date.now()) {
  const db = getDb();
  const messages = db
    .select()
    .from(roomMessages)
    .where(eq(roomMessages.roomId, roomId))
    .orderBy(desc(roomMessages.createdAt))
    .limit(MESSAGE_LIMIT)
    .all()
    .reverse();
  const mutes = db
    .select({ nickname: roomMutes.nickname })
    .from(roomMutes)
    .where(eq(roomMutes.roomId, roomId))
    .all()
    .map((m) => m.nickname);
  const queue = db
    .select()
    .from(roomQueue)
    .where(eq(roomQueue.roomId, roomId))
    .orderBy(asc(roomQueue.position))
    .all();
  const reactions = db
    .select()
    .from(roomReactions)
    .where(
      and(
        eq(roomReactions.roomId, roomId),
        gt(roomReactions.createdAt, new Date(nowMs - REACTION_WINDOW_MS)),
      ),
    )
    .orderBy(asc(roomReactions.createdAt))
    .all();
  const members = db
    .select({
      memberId: roomMembers.memberId,
      nickname: roomMembers.nickname,
      userId: roomMembers.userId,
    })
    .from(roomMembers)
    .where(eq(roomMembers.roomId, roomId))
    .orderBy(desc(roomMembers.lastSeenAt))
    .limit(ROSTER_LIMIT)
    .all()
    .map((m) => ({ memberId: m.memberId, nickname: m.nickname, isUser: Boolean(m.userId) }));
  return { messages, mutes, queue, reactions, members };
}

export function getRoomByCode(code: string): RoomRow | undefined {
  return getDb()
    .select()
    .from(rooms)
    .where(eq(rooms.code, String(code || "").toUpperCase()))
    .get();
}

/** Bump chat revision (chat / queue / mute / reaction changed) and wake SSE (B1). */
export function bumpChatRevision(room: { id: string; code: string }): number {
  const row = getDb()
    .update(rooms)
    .set({ chatRevision: sql`${rooms.chatRevision} + 1` })
    .where(eq(rooms.id, room.id))
    .returning({ chatRevision: rooms.chatRevision })
    .get();
  notifyRoom(room.code);
  return row?.chatRevision ?? 0;
}

/** Display nickname from the roster (C1) — never from the request body. */
export function rosterNickname(
  roomId: string,
  memberId: string,
  fallback: string,
): string {
  const row = getDb()
    .select({ nickname: roomMembers.nickname })
    .from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.memberId, memberId)))
    .get();
  return (row?.nickname || fallback || "Гость").trim().slice(0, 64) || "Гость";
}

/** Mark the member as seen (SSE connect / heartbeat). Cheap, best-effort. */
export function touchRoomMember(roomId: string, memberId: string): void {
  try {
    getDb()
      .update(roomMembers)
      .set({ lastSeenAt: new Date() })
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.memberId, memberId)))
      .run();
  } catch {
    /* non-fatal */
  }
}

export type RoomRole = "host" | "cohost" | "dj" | "muted";

/** rolesJson: `{ "<memberId>": "cohost" | "dj" | "muted" }` (legacy keys: nicknames). */
export function parseRoomRoles(raw: string | null | undefined): Record<string, RoomRole> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, RoomRole> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === "cohost" || v === "dj" || v === "muted" || v === "host") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function roomRoleOf(
  room: Pick<RoomRow, "rolesJson">,
  claims: { memberId: string; nickname: string } | null,
): RoomRole | null {
  if (!claims) return null;
  const roles = parseRoomRoles(room.rolesJson);
  return roles[claims.memberId] ?? roles[claims.nickname.toLowerCase()] ?? null;
}
