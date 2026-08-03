import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shortsSettings } from "@/lib/db/schema";

export type ShortsCrawlSettings = {
  crawlEnabled: boolean;
  crawlHourMsk: number;
  crawlMinuteMsk: number;
  lastCrawlDateMsk: string | null;
  updatedAt: string;
};

const SETTINGS_ID = "default";

/** Current calendar date in Europe/Moscow as YYYY-MM-DD. */
export function mskDateString(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Hour (0–23) and minute in Europe/Moscow. */
export function mskClock(now = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return { hour, minute };
}

function clampHour(n: number) {
  return Math.max(0, Math.min(23, Math.floor(n)));
}

function clampMinute(n: number) {
  return Math.max(0, Math.min(59, Math.floor(n)));
}

function ensureRow() {
  const db = getDb();
  const existing = db
    .select()
    .from(shortsSettings)
    .where(eq(shortsSettings.id, SETTINGS_ID))
    .get();
  if (existing) return existing;

  const now = new Date();
  db.insert(shortsSettings)
    .values({
      id: SETTINGS_ID,
      crawlEnabled: false,
      crawlHourMsk: 10,
      crawlMinuteMsk: 0,
      lastCrawlDateMsk: null,
      updatedAt: now,
    })
    .run();

  return db
    .select()
    .from(shortsSettings)
    .where(eq(shortsSettings.id, SETTINGS_ID))
    .get()!;
}

function serialize(row: typeof shortsSettings.$inferSelect): ShortsCrawlSettings {
  return {
    crawlEnabled: Boolean(row.crawlEnabled),
    crawlHourMsk: row.crawlHourMsk,
    crawlMinuteMsk: row.crawlMinuteMsk,
    lastCrawlDateMsk: row.lastCrawlDateMsk,
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : new Date(row.updatedAt).toISOString(),
  };
}

export function getShortsCrawlSettings(): ShortsCrawlSettings {
  return serialize(ensureRow());
}

export function updateShortsCrawlSettings(input: {
  crawlEnabled?: boolean;
  crawlHourMsk?: number;
  crawlMinuteMsk?: number;
}): ShortsCrawlSettings {
  ensureRow();
  const db = getDb();
  const patch: Partial<typeof shortsSettings.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof input.crawlEnabled === "boolean") {
    patch.crawlEnabled = input.crawlEnabled;
  }
  if (typeof input.crawlHourMsk === "number" && Number.isFinite(input.crawlHourMsk)) {
    patch.crawlHourMsk = clampHour(input.crawlHourMsk);
  }
  if (
    typeof input.crawlMinuteMsk === "number" &&
    Number.isFinite(input.crawlMinuteMsk)
  ) {
    patch.crawlMinuteMsk = clampMinute(input.crawlMinuteMsk);
  }
  db.update(shortsSettings)
    .set(patch)
    .where(eq(shortsSettings.id, SETTINGS_ID))
    .run();
  return getShortsCrawlSettings();
}

export function markShortsCrawlRanToday(now = new Date()): void {
  ensureRow();
  const db = getDb();
  db.update(shortsSettings)
    .set({
      lastCrawlDateMsk: mskDateString(now),
      updatedAt: now,
    })
    .where(eq(shortsSettings.id, SETTINGS_ID))
    .run();
}

/**
 * True when auto-crawl is enabled, MSK clock is at/past today's schedule,
 * and we have not already crawled on this MSK calendar day.
 */
export function isShortsCrawlDue(now = new Date()): boolean {
  const s = getShortsCrawlSettings();
  if (!s.crawlEnabled) return false;
  const today = mskDateString(now);
  if (s.lastCrawlDateMsk === today) return false;
  const { hour, minute } = mskClock(now);
  const nowMins = hour * 60 + minute;
  const dueMins = s.crawlHourMsk * 60 + s.crawlMinuteMsk;
  return nowMins >= dueMins;
}
