import { eq } from "drizzle-orm";
import { isTeam404Member } from "@/lib/auth/team";
import { getDb } from "@/lib/db";
import { userStreaks, users } from "@/lib/db/schema";

const NANDA_STREAK = 404;

function nandaStreakOverride(userId: string): boolean {
  const user = getDb().select().from(users).where(eq(users.id, userId)).get();
  return Boolean(user && isTeam404Member(user));
}

/** Minimum seconds of progress in one update to count as a streak day. */
export const STREAK_MIN_SECONDS = 120;

function mskDateString(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function prevMskDate(ymd: string): string {
  const [y, m, day] = ymd.split("-").map(Number);
  // Noon UTC avoids DST edge when shifting calendar days in MSK.
  const dt = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return mskDateString(dt);
}

export type StreakSnapshot = {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
};

/**
 * Record a meaningful watch day for streak.
 * Call when: episode advanced OR seconds >= STREAK_MIN_SECONDS.
 */
export function recordWatchStreak(userId: string): StreakSnapshot {
  if (nandaStreakOverride(userId)) {
    const db = getDb();
    const today = mskDateString();
    const now = new Date();
    const row = db.select().from(userStreaks).where(eq(userStreaks.userId, userId)).get();
    if (!row) {
      db.insert(userStreaks)
        .values({
          userId,
          currentStreak: NANDA_STREAK,
          longestStreak: NANDA_STREAK,
          lastActiveDate: today,
          updatedAt: now,
        })
        .run();
    } else {
      db.update(userStreaks)
        .set({
          currentStreak: NANDA_STREAK,
          longestStreak: Math.max(row.longestStreak, NANDA_STREAK),
          lastActiveDate: today,
          updatedAt: now,
        })
        .where(eq(userStreaks.userId, userId))
        .run();
    }
    return {
      currentStreak: NANDA_STREAK,
      longestStreak: NANDA_STREAK,
      lastActiveDate: today,
    };
  }
  const db = getDb();
  const today = mskDateString();
  const now = new Date();
  const row = db.select().from(userStreaks).where(eq(userStreaks.userId, userId)).get();

  if (!row) {
    db.insert(userStreaks)
      .values({
        userId,
        currentStreak: 1,
        longestStreak: 1,
        lastActiveDate: today,
        updatedAt: now,
      })
      .run();
    return { currentStreak: 1, longestStreak: 1, lastActiveDate: today };
  }

  if (row.lastActiveDate === today) {
    return {
      currentStreak: row.currentStreak,
      longestStreak: row.longestStreak,
      lastActiveDate: row.lastActiveDate,
    };
  }

  const continued = row.lastActiveDate === prevMskDate(today);
  const current = continued ? row.currentStreak + 1 : 1;
  const longest = Math.max(row.longestStreak, current);

  db.update(userStreaks)
    .set({
      currentStreak: current,
      longestStreak: longest,
      lastActiveDate: today,
      updatedAt: now,
    })
    .where(eq(userStreaks.userId, userId))
    .run();

  return {
    currentStreak: current,
    longestStreak: longest,
    lastActiveDate: today,
  };
}

export function getUserStreak(userId: string): StreakSnapshot {
  if (nandaStreakOverride(userId)) {
    return {
      currentStreak: NANDA_STREAK,
      longestStreak: NANDA_STREAK,
      lastActiveDate: mskDateString(),
    };
  }
  const row = getDb()
    .select()
    .from(userStreaks)
    .where(eq(userStreaks.userId, userId))
    .get();
  if (!row) {
    return { currentStreak: 0, longestStreak: 0, lastActiveDate: null };
  }
  const today = mskDateString();
  // Soft-expire display: if missed yesterday and not today, show 0 current.
  const active =
    row.lastActiveDate === today || row.lastActiveDate === prevMskDate(today);
  return {
    currentStreak: active ? row.currentStreak : 0,
    longestStreak: row.longestStreak,
    lastActiveDate: row.lastActiveDate,
  };
}

/** Whether a progress write is "meaningful" for streak purposes. */
export function isMeaningfulWatchProgress(opts: {
  seconds?: number | null;
  episodeAdvanced: boolean;
}): boolean {
  if (opts.episodeAdvanced) return true;
  return (opts.seconds ?? 0) >= STREAK_MIN_SECONDS;
}
