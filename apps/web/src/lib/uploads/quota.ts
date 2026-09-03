import { and, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { uploadAbuseEvents, users } from "@/lib/db/schema";

const WINDOW_MS = 60 * 60 * 1000;
const SOFT_LIMIT = 8;
const HARD_LIMIT = 20;
const THROTTLE_MS = 30 * 60 * 1000;
const BAN_MS = 24 * 60 * 60 * 1000;

export type UploadGate =
  | { ok: true }
  | { ok: false; error: "upload_banned" | "upload_throttled"; until: Date };

/** Check ban/throttle before accepting avatar/banner upload. */
export function checkUploadGate(userId: string): UploadGate {
  const row = getDb()
    .select({
      uploadBanUntil: users.uploadBanUntil,
      uploadThrottleUntil: users.uploadThrottleUntil,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!row) return { ok: true };
  const now = Date.now();
  if (row.uploadBanUntil && row.uploadBanUntil.getTime() > now) {
    return { ok: false, error: "upload_banned", until: row.uploadBanUntil };
  }
  if (row.uploadThrottleUntil && row.uploadThrottleUntil.getTime() > now) {
    return { ok: false, error: "upload_throttled", until: row.uploadThrottleUntil };
  }
  return { ok: true };
}

/** Record attempt and escalate throttle/ban on repeated abuse. */
export function recordUploadAttempt(userId: string, kind: "avatar" | "banner") {
  const db = getDb();
  const now = new Date();
  db.insert(uploadAbuseEvents)
    .values({
      id: crypto.randomUUID(),
      userId,
      kind,
      createdAt: now,
    })
    .run();

  const since = new Date(now.getTime() - WINDOW_MS);
  const countRow = db
    .select({ n: sql<number>`count(*)` })
    .from(uploadAbuseEvents)
    .where(
      and(eq(uploadAbuseEvents.userId, userId), gte(uploadAbuseEvents.createdAt, since)),
    )
    .get();
  const n = Number(countRow?.n || 0);
  if (n >= HARD_LIMIT) {
    db.update(users)
      .set({
        uploadBanUntil: new Date(now.getTime() + BAN_MS),
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .run();
  } else if (n >= SOFT_LIMIT) {
    db.update(users)
      .set({
        uploadThrottleUntil: new Date(now.getTime() + THROTTLE_MS),
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .run();
  }
}
