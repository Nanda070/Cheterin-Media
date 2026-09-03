import { eq, gte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { roomOnlineHourly, rooms } from "@/lib/db/schema";

/** Sample current anonymous room viewer totals into the hourly bucket. */
export function sampleRoomOnline() {
  const db = getDb();
  const all = db.select().from(rooms).all();
  const totalViewers = all.reduce((s, r) => s + (r.lastViewerCount || 0), 0);
  const roomCount = all.filter((r) => !r.killReason).length;
  const now = Date.now();
  const bucketMs = Math.floor(now / 3_600_000) * 3_600_000;
  const bucketHour = new Date(bucketMs);
  const existing = db
    .select()
    .from(roomOnlineHourly)
    .where(eq(roomOnlineHourly.bucketHour, bucketHour))
    .get();

  if (existing) {
    const samples = existing.sampleCount + 1;
    const avgViewers = Math.round(
      (existing.totalViewers * existing.sampleCount + totalViewers) / samples,
    );
    const avgRooms = Math.round(
      (existing.roomCount * existing.sampleCount + roomCount) / samples,
    );
    db.update(roomOnlineHourly)
      .set({
        totalViewers: avgViewers,
        roomCount: avgRooms,
        sampleCount: samples,
      })
      .where(eq(roomOnlineHourly.bucketHour, bucketHour))
      .run();
    return;
  }

  try {
    db.insert(roomOnlineHourly)
      .values({
        bucketHour,
        totalViewers,
        roomCount,
        sampleCount: 1,
      })
      .run();
  } catch {
    /* race — ignore */
  }
}

export function getRoomOnlineLast24h() {
  const since = new Date(Date.now() - 24 * 3_600_000);
  return getDb()
    .select()
    .from(roomOnlineHourly)
    .where(gte(roomOnlineHourly.bucketHour, since))
    .all()
    .sort((a, b) => a.bucketHour.getTime() - b.bucketHour.getTime())
    .map((r) => ({
      hour: r.bucketHour.toISOString(),
      viewers: r.totalViewers,
      rooms: r.roomCount,
    }));
}
