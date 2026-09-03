import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { seasonPassProgress } from "@/lib/db/schema";

/** Simple calendar season id, e.g. 2026-summer. */
export function currentSeasonId(d = new Date()): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const season =
    m < 3 ? "winter" : m < 6 ? "spring" : m < 9 ? "summer" : "autumn";
  return `${y}-${season}`;
}

const BADGE_THRESHOLDS: Array<{ xp: number; id: string; label: string }> = [
  { xp: 3, id: "season_rookie", label: "Сезонный новичок" },
  { xp: 10, id: "season_regular", label: "Сезонный зритель" },
  { xp: 25, id: "season_veteran", label: "Ветеран онгоингов" },
  { xp: 50, id: "season_legend", label: "Легенда сезона" },
];

export function seasonBadgeMeta() {
  return BADGE_THRESHOLDS;
}

/** +1 XP when user watches an ongoing episode (idempotent soft bump). */
export function bumpSeasonPassXp(userId: string, amount = 1) {
  const db = getDb();
  const seasonId = currentSeasonId();
  const now = new Date();
  const existing = db
    .select()
    .from(seasonPassProgress)
    .where(
      and(
        eq(seasonPassProgress.userId, userId),
        eq(seasonPassProgress.seasonId, seasonId),
      ),
    )
    .get();

  let xp = amount;
  let badges: string[] = [];
  if (existing) {
    xp = existing.xp + amount;
    try {
      badges = existing.badgesJson ? (JSON.parse(existing.badgesJson) as string[]) : [];
    } catch {
      badges = [];
    }
  }
  for (const b of BADGE_THRESHOLDS) {
    if (xp >= b.xp && !badges.includes(b.id)) badges.push(b.id);
  }
  const badgesJson = JSON.stringify(badges);
  if (existing) {
    db.update(seasonPassProgress)
      .set({ xp, badgesJson, updatedAt: now })
      .where(eq(seasonPassProgress.id, existing.id))
      .run();
  } else {
    db.insert(seasonPassProgress)
      .values({
        id: crypto.randomUUID(),
        userId,
        seasonId,
        xp,
        badgesJson,
        updatedAt: now,
      })
      .run();
  }
  return { seasonId, xp, badges };
}

export function getSeasonPass(userId: string) {
  const seasonId = currentSeasonId();
  const row = getDb()
    .select()
    .from(seasonPassProgress)
    .where(
      and(
        eq(seasonPassProgress.userId, userId),
        eq(seasonPassProgress.seasonId, seasonId),
      ),
    )
    .get();
  let badges: string[] = [];
  try {
    badges = row?.badgesJson ? (JSON.parse(row.badgesJson) as string[]) : [];
  } catch {
    badges = [];
  }
  return {
    seasonId,
    xp: row?.xp || 0,
    badges,
    nextAt: BADGE_THRESHOLDS.find((b) => (row?.xp || 0) < b.xp)?.xp ?? null,
  };
}
