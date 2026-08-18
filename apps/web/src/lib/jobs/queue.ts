import { and, asc, eq, lte } from "drizzle-orm";
import { fetchAnicliOngoing } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached } from "@/lib/catalog/fetch-unified";
import { rememberCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { backgroundJobs } from "@/lib/db/schema";
import { detectAndNotifyNewEpisodes } from "@/lib/notifications/new-episodes";
import { purgeExpiredShorts } from "@/lib/shorts/purge";
import { warmResolveCacheForTopTitles } from "@/lib/watch/resolve-warmup";

export type JobType =
  | "catalog_refresh"
  | "catalog_warmup"
  | "resolve_warmup"
  | "shorts_purge"
  | "notify_new_episodes";

const MAX_ATTEMPTS = 3;

export function enqueueJob(
  type: JobType,
  payload?: Record<string, unknown> | null,
  scheduleAt = new Date(),
) {
  const id = crypto.randomUUID();
  const now = new Date();
  getDb()
    .insert(backgroundJobs)
    .values({
      id,
      type,
      payload: payload ? JSON.stringify(payload) : null,
      status: "pending",
      attempts: 0,
      error: null,
      scheduledAt: scheduleAt,
      startedAt: null,
      finishedAt: null,
      createdAt: now,
    })
    .run();
  return id;
}

async function runJob(type: string): Promise<void> {
  if (type === "catalog_refresh") {
    const { results, meta } = await fetchUnifiedCatalogCached({
      page: 1,
      limit: 48,
      refresh: true,
    });
    if (results.length) rememberCatalogSnapshot(results, meta);
    // Idempotent episode notifications after catalog refresh (no Discord).
    await detectAndNotifyNewEpisodes();
    return;
  }
  if (type === "catalog_warmup") {
    await fetchAnicliOngoing();
    const { results, meta } = await fetchUnifiedCatalogCached({ page: 1, limit: 48 });
    if (results.length) rememberCatalogSnapshot(results, meta);
    await detectAndNotifyNewEpisodes();
    await warmResolveCacheForTopTitles(100);
    return;
  }
  if (type === "resolve_warmup") {
    await warmResolveCacheForTopTitles(100);
    return;
  }
  if (type === "notify_new_episodes") {
    await detectAndNotifyNewEpisodes();
    return;
  }
  if (type === "shorts_purge") {
    purgeExpiredShorts(new Date());
    return;
  }
  throw new Error(`unknown_job:${type}`);
}

/** Process up to `limit` pending jobs. Safe to call from cron tick. */
export async function processJobQueue(limit = 2): Promise<{
  processed: number;
  done: number;
  failed: number;
}> {
  const db = getDb();
  const now = new Date();
  const pending = db
    .select()
    .from(backgroundJobs)
    .where(
      and(eq(backgroundJobs.status, "pending"), lte(backgroundJobs.scheduledAt, now)),
    )
    .orderBy(asc(backgroundJobs.scheduledAt))
    .limit(limit)
    .all();

  let done = 0;
  let failed = 0;

  for (const job of pending) {
    db.update(backgroundJobs)
      .set({
        status: "running",
        startedAt: new Date(),
        attempts: job.attempts + 1,
      })
      .where(eq(backgroundJobs.id, job.id))
      .run();

    try {
      await runJob(job.type);
      db.update(backgroundJobs)
        .set({
          status: "done",
          finishedAt: new Date(),
          error: null,
        })
        .where(eq(backgroundJobs.id, job.id))
        .run();
      done += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : "job_failed";
      const attempts = job.attempts + 1;
      const giveUp = attempts >= MAX_ATTEMPTS;
      db.update(backgroundJobs)
        .set({
          status: giveUp ? "failed" : "pending",
          error: message,
          finishedAt: giveUp ? new Date() : null,
          scheduledAt: giveUp
            ? job.scheduledAt
            : new Date(Date.now() + attempts * 30_000),
        })
        .where(eq(backgroundJobs.id, job.id))
        .run();
      failed += 1;
    }
  }

  return { processed: pending.length, done, failed };
}

export function listRecentJobs(limit = 20) {
  return getDb()
    .select()
    .from(backgroundJobs)
    .orderBy(asc(backgroundJobs.createdAt))
    .all()
    .slice(-limit)
    .reverse();
}
