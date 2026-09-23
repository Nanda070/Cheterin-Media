import { NextResponse } from "next/server";
import { enqueueJob, processJobQueue, type JobType } from "@/lib/jobs/queue";

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

/** Europe/Moscow calendar day key (YYYY-MM-DD) — scopes once-per-day job dedupe. */
export function moscowDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function moscowHour(date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Moscow",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date),
  );
}

/**
 * Enqueue this tick's cron jobs with dedupe so a scheduler firing every 10m never piles up
 * duplicate pending/running `notify_new_episodes` / `sample_room_online` (D5): each uses its
 * own type name as the dedupe key, so a new job is only queued once the prior one finished.
 *
 * The once-daily jobs (`notify_digest` at hour 10, `db_vacuum`/`shikimori_daily_sync`/
 * `cleanup_expired` at hour 4) are gated separately: their hour window spans six 10-minute
 * ticks, so they use a day-scoped dedupe key with `dedupeScope: "any"` — that blocks a repeat
 * enqueue for the rest of the day even after the first run of the day already completed.
 *
 * Returns the job types actually enqueued this tick (skipped dedupes are omitted).
 */
export function enqueueCronJobs(now = new Date()): JobType[] {
  const dayKey = moscowDateKey(now);
  const hour = moscowHour(now);
  const enqueued: JobType[] = [];

  const tick = (type: JobType) => {
    const id = enqueueJob(type, null, now, { dedupeKey: type });
    if (id) enqueued.push(type);
  };
  const daily = (type: JobType) => {
    const id = enqueueJob(type, null, now, {
      dedupeKey: `${type}:${dayKey}`,
      dedupeScope: "any",
    });
    if (id) enqueued.push(type);
  };

  tick("notify_new_episodes");
  tick("sample_room_online");
  if (hour === 10) daily("notify_digest");
  if (hour === 4) {
    daily("db_vacuum");
    daily("shikimori_daily_sync");
    daily("cleanup_expired");
  }
  return enqueued;
}

/** Protected scheduler tick for production systemd timer/crontab. */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const enqueued = enqueueCronJobs();
  const result = await processJobQueue(3);
  return NextResponse.json({ ok: true, enqueued, ...result });
}

export async function POST(req: Request) {
  return GET(req);
}
