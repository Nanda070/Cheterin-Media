import { and, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { softFetchEpisodeMinutes } from "@/lib/shikimori/client";
import { dropNights, roomMembers, rooms, users, valqauymAttendance } from "@/lib/db/schema";
import { VALQAUYM_COMMUNITY, VALQAUYM_TIMEOUT_MS, signAttendanceBody, valqauymConfig } from "./config";

/** Fallback when neither the room player nor Shikimori knows the length. */
export const EPISODE_SEC = 24 * 60;
export const WATCHED_SHARE = 0.8;
/** Drop counts as finished this long after the episode should have ended (pauses). */
export const FINISH_SLACK_MS = 20 * 60 * 1000;
export const RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Who watched ≥ 80 % in the room: time present counted from drop start
 * (joining early does not count) to the last heartbeat.
 */
export function watchedEnough(
  m: { joinedAt: Date; lastSeenAt: Date },
  startsAt: Date,
  episodeSec = EPISODE_SEC,
): boolean {
  const from = Math.max(m.joinedAt.getTime(), startsAt.getTime());
  return m.lastSeenAt.getTime() - from >= episodeSec * WATCHED_SHARE * 1000;
}

/**
 * Stable body so the signature and Val Qauym dedupe are reproducible.
 * `coins` (per attendee, from the panel) is omitted entirely when unset.
 */
export function buildAttendanceBody(
  dropId: string,
  finishedAt: Date,
  discordIds: string[],
  coins?: number | null,
) {
  return JSON.stringify({
    drop_id: dropId,
    finished_at: finishedAt.toISOString(),
    ...(coins != null && Number.isInteger(coins) ? { coins } : {}),
    discord_ids: [...new Set(discordIds)].sort(),
  });
}

/**
 * Episode length for the 80 % rule: host player (room) → Shikimori minutes → 24 min.
 * Implausible values are ignored.
 */
export function resolveEpisodeSec(
  roomSec: number | null | undefined,
  shikimoriMinutes: number | null | undefined,
): number {
  if (roomSec && roomSec >= 60 && roomSec <= 4 * 3600) return Math.round(roomSec);
  if (shikimoriMinutes && shikimoriMinutes >= 1 && shikimoriMinutes <= 240) {
    return Math.round(shikimoriMinutes * 60);
  }
  return EPISODE_SEC;
}

/** Backoff 5 min · 2^n, capped at 6 h. */
export function nextRetryDelayMs(attempts: number): number {
  return Math.min(5 * 60 * 1000 * 2 ** Math.max(0, attempts - 1), 6 * 60 * 60 * 1000);
}

export function attendeesForDrop(
  drop: { roomCode: string | null; startsAt: Date },
  shikimoriMinutes?: number | null,
) {
  if (!drop.roomCode) return [];
  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, drop.roomCode)).get();
  if (!room) return [];
  const rows = db
    .select({
      userId: users.id,
      username: users.username,
      discordId: users.discordId,
      joinedAt: roomMembers.joinedAt,
      lastSeenAt: roomMembers.lastSeenAt,
    })
    .from(roomMembers)
    .innerJoin(users, eq(roomMembers.userId, users.id))
    .where(and(eq(roomMembers.roomId, room.id), isNotNull(users.discordId)))
    .all();
  const episodeSec = resolveEpisodeSec(room.mediaDurationSec, shikimoriMinutes);
  return rows.filter((r) => watchedEnough(r, drop.startsAt, episodeSec));
}

const minutesCache = new Map<number, number | null>();

/**
 * Queue one outbox row per finished tagged drop (idempotent by drop id).
 * A drop is finished once its episode length + 20 min slack has passed.
 */
export async function enqueueFinishedDrops(
  now = new Date(),
  episodeMinutes: (shikimoriId: number) => Promise<number | null> = softFetchEpisodeMinutes,
) {
  const db = getDb();
  const queued = new Set(
    db.select({ id: valqauymAttendance.dropId }).from(valqauymAttendance).all().map((r) => r.id),
  );
  const candidates = db
    .select()
    .from(dropNights)
    .where(
      and(
        eq(dropNights.community, VALQAUYM_COMMUNITY),
        inArray(dropNights.status, ["live", "ended"]),
        lte(dropNights.startsAt, new Date(now.getTime() - FINISH_SLACK_MS)),
      ),
    )
    .all()
    .filter((d) => !queued.has(d.id));
  for (const drop of candidates) {
    const room = drop.roomCode
      ? db.select().from(rooms).where(eq(rooms.code, drop.roomCode)).get()
      : undefined;
    let minutes: number | null = null;
    if (!room?.mediaDurationSec) {
      if (!minutesCache.has(drop.shikimoriId)) {
        minutesCache.set(drop.shikimoriId, await episodeMinutes(drop.shikimoriId).catch(() => null));
      }
      minutes = minutesCache.get(drop.shikimoriId) ?? null;
    }
    const episodeSec = resolveEpisodeSec(room?.mediaDurationSec, minutes);
    const finishedAt = new Date(drop.startsAt.getTime() + episodeSec * 1000 + FINISH_SLACK_MS);
    if (finishedAt > now) continue;
    const ids = attendeesForDrop(drop, minutes).map((a) => a.discordId as string);
    db.insert(valqauymAttendance)
      .values({
        dropId: drop.id,
        body: buildAttendanceBody(drop.id, finishedAt, ids, drop.valqauymReward),
        attempts: 0,
        firstAttemptAt: now,
        nextAttemptAt: now,
      })
      .onConflictDoNothing()
      .run();
  }
}

export async function postAttendance(body: string, fetchImpl: FetchLike = fetch) {
  const cfg = valqauymConfig();
  if (!cfg.hmacSecret) return { ok: false, error: "no_secret" };
  try {
    const res = await fetchImpl(`${cfg.apiUrl}/api/integrations/chetmedia/attendance`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": signAttendanceBody(body, cfg.hmacSecret),
      },
      body,
      signal: AbortSignal.timeout(VALQAUYM_TIMEOUT_MS * 3),
      cache: "no-store",
    });
    return res.ok ? { ok: true } : { ok: false, error: `http_${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : "fetch_failed" };
  }
}

export async function deliverPendingAttendance(now = new Date(), fetchImpl?: FetchLike) {
  const db = getDb();
  const pending = db
    .select()
    .from(valqauymAttendance)
    .where(
      and(
        isNull(valqauymAttendance.sentAt),
        isNull(valqauymAttendance.givenUpAt),
        lte(valqauymAttendance.nextAttemptAt, now),
      ),
    )
    .limit(10)
    .all();
  for (const row of pending) {
    const attempts = row.attempts + 1;
    const r = await postAttendance(row.body, fetchImpl);
    if (r.ok) {
      db.update(valqauymAttendance)
        .set({ attempts, sentAt: now, lastError: null })
        .where(eq(valqauymAttendance.dropId, row.dropId))
        .run();
      continue;
    }
    const next = new Date(now.getTime() + nextRetryDelayMs(attempts));
    const expired = next.getTime() - row.firstAttemptAt.getTime() > RETRY_WINDOW_MS;
    db.update(valqauymAttendance)
      .set({
        attempts,
        lastError: r.error,
        nextAttemptAt: next,
        givenUpAt: expired ? now : null,
      })
      .where(eq(valqauymAttendance.dropId, row.dropId))
      .run();
  }
}

/** Panel «повторная отправка»: same body (same drop_id), fresh 24 h window. */
export function requeueAttendance(dropId: string, now = new Date()) {
  const db = getDb();
  const row = db.select().from(valqauymAttendance).where(eq(valqauymAttendance.dropId, dropId)).get();
  const drop = db.select().from(dropNights).where(eq(dropNights.id, dropId)).get();
  if (!row) return;
  // Re-sign with the panel's current per-person sum; attendees stay as recorded.
  const prev = JSON.parse(row.body) as { finished_at: string; discord_ids: string[] };
  const body = buildAttendanceBody(
    dropId,
    new Date(prev.finished_at),
    prev.discord_ids,
    drop?.valqauymReward,
  );
  db.update(valqauymAttendance)
    .set({ body, sentAt: null, givenUpAt: null, nextAttemptAt: now, firstAttemptAt: now })
    .where(eq(valqauymAttendance.dropId, dropId))
    .run();
}

let running = false;
/** Soft tick from drop lifecycle; no-op while the integration is off. */
export function tickValqauymAttendance(now = new Date()) {
  if (!valqauymConfig().enabled || running) return;
  running = true;
  void enqueueFinishedDrops(now)
    .then(() => deliverPendingAttendance(now))
    .catch(() => {})
    .finally(() => {
      running = false;
    });
}
