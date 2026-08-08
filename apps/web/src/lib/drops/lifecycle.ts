import { and, asc, eq, gt, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { dropNights, rooms } from "@/lib/db/schema";

function makeRoomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

/** Flip scheduled → live when startsAt passed; ensure a room exists. Soft, no bridge. */
export function syncDropLifecycle(now = new Date()) {
  const db = getDb();
  const due = db
    .select()
    .from(dropNights)
    .where(
      and(eq(dropNights.status, "scheduled"), lte(dropNights.startsAt, now)),
    )
    .all();

  for (const drop of due) {
    let roomCode = drop.roomCode;
    if (!roomCode) {
      roomCode = ensureDropRoom(drop);
    }
    db.update(dropNights)
      .set({
        status: "live",
        roomCode,
        updatedAt: now,
      })
      .where(eq(dropNights.id, drop.id))
      .run();
  }

  // Auto-end drops older than 6h after start.
  const cutoff = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  db.update(dropNights)
    .set({ status: "ended", updatedAt: now })
    .where(
      and(eq(dropNights.status, "live"), lte(dropNights.startsAt, cutoff)),
    )
    .run();
}

export function ensureDropRoom(drop: {
  id: string;
  roomCode: string | null;
  slug: string;
  title: string;
  shikimoriId: number;
  episode: number;
  createdBy: string | null;
}): string {
  const db = getDb();
  // Re-read: concurrent joins may have already attached a room.
  const fresh = db.select().from(dropNights).where(eq(dropNights.id, drop.id)).get();
  const linked = fresh?.roomCode || drop.roomCode;
  if (linked) {
    const existing = db.select().from(rooms).where(eq(rooms.code, linked)).get();
    if (existing) return linked;
  }

  const now = new Date();
  let code = makeRoomCode();
  for (let i = 0; i < 6; i++) {
    if (!db.select().from(rooms).where(eq(rooms.code, code)).get()) break;
    code = makeRoomCode();
  }

  try {
    db.insert(rooms)
      .values({
        id: crypto.randomUUID(),
        code,
        hostId: drop.createdBy,
        hostName: "Drop Night",
        slug: drop.slug,
        title: drop.title,
        shikimoriId: drop.shikimoriId,
        episode: drop.episode,
        playing: false,
        currentTime: 0,
        syncRevision: 0,
        cinemaMode: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  } catch {
    const again = db.select().from(dropNights).where(eq(dropNights.id, drop.id)).get();
    if (again?.roomCode) {
      const existing = db
        .select()
        .from(rooms)
        .where(eq(rooms.code, again.roomCode))
        .get();
      if (existing) return again.roomCode;
    }
    throw new Error("drop_room_create_failed");
  }

  // Only claim the link if room_code is still null (race-safe).
  db.update(dropNights)
    .set({ roomCode: code, updatedAt: now })
    .where(and(eq(dropNights.id, drop.id), isNull(dropNights.roomCode)))
    .run();

  const winner = db.select().from(dropNights).where(eq(dropNights.id, drop.id)).get();
  if (winner?.roomCode && winner.roomCode !== code) {
    // Lost the race — keep the linked room; orphan room row is harmless.
    return winner.roomCode;
  }

  if (!winner?.roomCode) {
    db.update(dropNights)
      .set({ roomCode: code, updatedAt: now })
      .where(eq(dropNights.id, drop.id))
      .run();
  }

  return winner?.roomCode || code;
}

export function listUpcomingDrops(limit = 6) {
  syncDropLifecycle();
  const now = new Date();
  const liveCutoff = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  return getDb()
    .select()
    .from(dropNights)
    .where(
      or(
        and(eq(dropNights.status, "scheduled"), gt(dropNights.startsAt, now)),
        and(
          eq(dropNights.status, "live"),
          gt(dropNights.startsAt, liveCutoff),
        ),
      ),
    )
    .orderBy(asc(dropNights.startsAt))
    .limit(limit)
    .all();
}
