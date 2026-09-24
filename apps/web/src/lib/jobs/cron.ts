import { enqueueJob, type JobType } from "@/lib/jobs/queue";

/** Europe/Moscow calendar day key (YYYY-MM-DD) for daily job dedupe. */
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

/** Enqueue scheduler jobs with active and day-scoped dedupe. */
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