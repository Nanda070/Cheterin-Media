import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

function mskMinutesNow(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return h * 60 + m;
}

export function inQuietHours(
  startMin: number | null | undefined,
  endMin: number | null | undefined,
  now = new Date(),
): boolean {
  if (startMin == null || endMin == null) return false;
  if (startMin === endMin) return false;
  const cur = mskMinutesNow(now);
  if (startMin < endMin) return cur >= startMin && cur < endMin;
  return cur >= startMin || cur < endMin;
}

export function userBlocksImmediateNotify(user: {
  notifyMuted?: boolean | null;
  notifyDigestEnabled?: boolean | null;
  notifyQuietStartMin?: number | null;
  notifyQuietEndMin?: number | null;
}): { skip: boolean; reason: "muted" | "digest" | "quiet" | null } {
  if (user.notifyMuted) return { skip: true, reason: "muted" };
  if (user.notifyDigestEnabled) return { skip: true, reason: "digest" };
  if (inQuietHours(user.notifyQuietStartMin, user.notifyQuietEndMin)) {
    return { skip: true, reason: "quiet" };
  }
  return { skip: false, reason: null };
}

export function setNotifyPrefs(
  userId: string,
  prefs: {
    notifyMuted?: boolean;
    notifyDigestEnabled?: boolean;
    notifyQuietStartMin?: number | null;
    notifyQuietEndMin?: number | null;
  },
) {
  getDb()
    .update(users)
    .set({
      ...prefs,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .run();
}
