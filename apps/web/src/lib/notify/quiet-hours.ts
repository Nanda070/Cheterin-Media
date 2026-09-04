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

/** Minutes until quiet hours start (MSK). Null if quiet hours off or already inside. */
export function minutesUntilQuietStart(
  startMin: number | null | undefined,
  endMin: number | null | undefined,
  now = new Date(),
): number | null {
  if (startMin == null || endMin == null) return null;
  if (startMin === endMin) return null;
  if (inQuietHours(startMin, endMin, now)) return null;
  const cur = mskMinutesNow(now);
  let delta = startMin - cur;
  if (delta <= 0) delta += 24 * 60;
  return delta;
}

/** Minutes remaining until quiet hours end (when currently inside). */
export function minutesUntilQuietEnd(
  startMin: number | null | undefined,
  endMin: number | null | undefined,
  now = new Date(),
): number | null {
  if (startMin == null || endMin == null) return null;
  if (!inQuietHours(startMin, endMin, now)) return null;
  const cur = mskMinutesNow(now);
  let delta = endMin - cur;
  if (delta <= 0) delta += 24 * 60;
  return delta;
}

export function formatQuietContextLine(opts: {
  notifyQuietStartMin?: number | null;
  notifyQuietEndMin?: number | null;
  episodeLabel?: string;
}): string | null {
  const untilStart = minutesUntilQuietStart(opts.notifyQuietStartMin, opts.notifyQuietEndMin);
  const untilEnd = minutesUntilQuietEnd(opts.notifyQuietStartMin, opts.notifyQuietEndMin);
  const ep = opts.episodeLabel || "серия";
  if (untilStart != null && untilStart > 0 && untilStart <= 90) {
    return `вышла ${ep} + у тебя ~${untilStart} мин до тихих часов`;
  }
  if (untilEnd != null && untilEnd > 0) {
    return `тихие часы ещё ~${untilEnd} мин — пуш отложен, в инбоксе уже есть`;
  }
  return null;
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
    notifyChannelPriority?: string | null;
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

export type NotifyChannel = "inapp" | "telegram" | "discord" | "browser";

const DEFAULT_PRIORITY: Record<NotifyChannel, number> = {
  inapp: 1,
  telegram: 2,
  discord: 3,
  browser: 4,
};

export function parseChannelPriority(raw: string | null | undefined): Record<NotifyChannel, number> {
  if (!raw) return { ...DEFAULT_PRIORITY };
  try {
    const parsed = JSON.parse(raw) as Partial<Record<NotifyChannel, number>>;
    return {
      inapp: typeof parsed.inapp === "number" ? parsed.inapp : DEFAULT_PRIORITY.inapp,
      telegram: typeof parsed.telegram === "number" ? parsed.telegram : DEFAULT_PRIORITY.telegram,
      discord: typeof parsed.discord === "number" ? parsed.discord : DEFAULT_PRIORITY.discord,
      browser: typeof parsed.browser === "number" ? parsed.browser : DEFAULT_PRIORITY.browser,
    };
  } catch {
    return { ...DEFAULT_PRIORITY };
  }
}

/** Map channel priority (lower number = higher) to inbox priority 0–2. */
export function inboxPriorityForChannel(
  channel: NotifyChannel,
  rawPrefs: string | null | undefined,
): number {
  const map = parseChannelPriority(rawPrefs);
  const rank = map[channel] ?? 4;
  if (rank <= 1) return 2;
  if (rank === 2) return 1;
  return 0;
}
