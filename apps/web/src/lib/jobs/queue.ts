import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { fetchAnicliOngoing } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached } from "@/lib/catalog/fetch-unified";
import { readCatalogSnapshot, rememberCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { backgroundJobs, catalogRefreshDiffs, users } from "@/lib/db/schema";
import { detectAndNotifyNewEpisodes } from "@/lib/notifications/new-episodes";
import { sampleRoomOnline } from "@/lib/rooms/online-graph";
import { importShikimoriListsForUser } from "@/lib/shikimori/lists-sync";
import { sendTelegramMessage } from "@/lib/notifications/external";
import { userBlocksImmediateNotify } from "@/lib/notify/quiet-hours";
import { invalidateResolveCache } from "@/lib/watch/resolve-guard";
import { warmResolveCacheForTopTitles } from "@/lib/watch/resolve-warmup";

export type JobType =
  | "catalog_refresh"
  | "catalog_warmup"
  | "resolve_warmup"
  | "notify_new_episodes"
  | "db_vacuum"
  | "notify_digest"
  | "shikimori_daily_sync"
  | "sample_room_online"
  | "abandoned_title_reminders"
  | "tg_channel_digest"
  | "cleanup_expired";

const MAX_ATTEMPTS = 3;

/** How long a claimed job stays owned by its worker before another tick may reclaim it. */
export const JOB_LEASE_MS = 10 * 60_000;

/**
 * Refresh cadence while `runJob` is in flight. Keep well under `JOB_LEASE_MS` so a long
 * notify/catalog tick cannot be reclaimed mid-run (security plan Phase D / R1).
 */
export const JOB_LEASE_HEARTBEAT_MS = 2 * 60_000;

let cachedWorkerId: string | null = null;

/** Identity of this process for job leases; stable per process, unique across restarts. */
export function getWorkerId(): string {
  if (!cachedWorkerId) {
    cachedWorkerId = `w${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return cachedWorkerId;
}

export type EnqueueOptions = {
  /** Dedupe key scoped to `type`; a duplicate enqueue is skipped per `dedupeScope`. */
  dedupeKey?: string;
  /**
   * "active" (default): skip only if a pending/running job with this type+dedupeKey already
   *   exists — safe for jobs that should re-run every tick once the prior run finishes
   *   (e.g. `notify_new_episodes`, `sample_room_online` every 10m).
   * "any": skip if ANY job (pending/running/done/failed) already used this exact key — for
   *   once-per-period jobs; pass a period-scoped key (e.g. `db_vacuum:2026-09-23`).
   */
  dedupeScope?: "active" | "any";
};

/** Enqueue a job. Returns the new job id. */
export function enqueueJob(
  type: JobType,
  payload?: Record<string, unknown> | null,
  scheduleAt?: Date,
): string;
/** Enqueue with dedupe. Returns `null` when skipped by an existing matching job. */
export function enqueueJob(
  type: JobType,
  payload?: Record<string, unknown> | null,
  scheduleAt?: Date,
  options?: EnqueueOptions,
): string | null;
export function enqueueJob(
  type: JobType,
  payload?: Record<string, unknown> | null,
  scheduleAt = new Date(),
  options?: EnqueueOptions,
): string | null {
  const dedupeKey = options?.dedupeKey?.trim() || null;
  const dedupeScope = options?.dedupeScope ?? "active";
  const db = getDb();

  if (dedupeKey) {
    // Use inArray — drizzle `or()` nested in `and()` generated invalid SQL ("near =").
    const filters = [
      eq(backgroundJobs.type, type),
      eq(backgroundJobs.dedupeKey, dedupeKey),
    ];
    if (dedupeScope === "active") {
      filters.push(inArray(backgroundJobs.status, ["pending", "running"]));
    }
    const existing = db
      .select({ id: backgroundJobs.id })
      .from(backgroundJobs)
      .where(and(...filters))
      .limit(1)
      .all();
    if (existing.length) return null;
  }

  const id = crypto.randomUUID();
  const now = new Date();
  try {
    db.insert(backgroundJobs)
      .values({
        id,
        type,
        payload: payload ? JSON.stringify(payload) : null,
        status: "pending",
        attempts: 0,
        error: null,
        dedupeKey,
        scheduledAt: scheduleAt,
        startedAt: null,
        finishedAt: null,
        createdAt: now,
      })
      .run();
  } catch (err) {
    // Unique constraint race (two ticks enqueueing the same active dedupeKey concurrently) —
    // treat as already-enqueued rather than surfacing a 500 from the cron route.
    if (err instanceof Error && /UNIQUE constraint/i.test(err.message)) return null;
    throw err;
  }
  return id;
}

async function runJob(type: string): Promise<void> {
  if (type === "catalog_refresh") {
    const before = new Set(
      (readCatalogSnapshot()?.results || []).map((c) => String(c.id)),
    );
    const { results, meta } = await fetchUnifiedCatalogCached({
      page: 1,
      limit: 48,
      refresh: true,
    });
    if (results.length) rememberCatalogSnapshot(results, meta);
    const after = new Set(results.map((c) => String(c.id)));
    const added = results.filter((c) => !before.has(String(c.id))).slice(0, 12);
    const removed = [...before].filter((id) => !after.has(id)).slice(0, 12);
    try {
      getDb()
        .insert(catalogRefreshDiffs)
        .values({
          id: crypto.randomUUID(),
          summary: `+${added.length} / −${removed.length}`,
          addedJson: JSON.stringify(
            added.map((c) => ({ id: c.id, title: c.title })),
          ),
          removedJson: JSON.stringify(removed),
          createdAt: new Date(),
        })
        .run();
    } catch {
      /* ignore */
    }
    for (const card of results.slice(0, 80)) {
      const sid = Number((card as { shikimori_id?: number }).shikimori_id);
      invalidateResolveCache({
        shikimoriId: Number.isFinite(sid) && sid > 0 ? sid : null,
        slug: typeof card.slug === "string" ? card.slug : null,
      });
    }
    await detectAndNotifyNewEpisodes();
    return;
  }
  if (type === "catalog_warmup") {
    await fetchAnicliOngoing();
    const { results, meta } = await fetchUnifiedCatalogCached({ page: 1, limit: 48 });
    if (results.length) rememberCatalogSnapshot(results, meta);
    await detectAndNotifyNewEpisodes();
    await warmResolveCacheForTopTitles(400);
    const { warmContinueWatching } = await import("@/lib/watch/resolve-warmup");
    await warmContinueWatching(30);
    return;
  }
  if (type === "resolve_warmup") {
    await warmResolveCacheForTopTitles(400);
    const { warmContinueWatching } = await import("@/lib/watch/resolve-warmup");
    await warmContinueWatching(30);
    return;
  }
  if (type === "notify_new_episodes") {
    await detectAndNotifyNewEpisodes();
    return;
  }
  if (type === "notify_digest") {
    const digestUsers = getDb()
      .select()
      .from(users)
      .all()
      .filter((u) => u.notifyDigestEnabled && !u.notifyMuted && u.telegramId);
    for (const u of digestUsers) {
      const block = userBlocksImmediateNotify({
        notifyMuted: u.notifyMuted,
        notifyDigestEnabled: false,
        notifyQuietStartMin: u.notifyQuietStartMin,
        notifyQuietEndMin: u.notifyQuietEndMin,
      });
      if (block.skip) continue;
      await sendTelegramMessage(
        u.telegramId!,
        "ChetMedia: проверьте уведомления о новых сериях на сайте — chetmedia.com/notifications",
      );
    }
    return;
  }
  if (type === "db_vacuum") {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Moscow",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()),
    );
    if (hour < 3 || hour > 5) return;
    const Database = (await import("better-sqlite3")).default;
    const { getDbPath, closeDb } = await import("@/lib/db");
    closeDb();
    const db = new Database(getDbPath());
    try {
      db.pragma("wal_checkpoint(PASSIVE)");
      db.exec("VACUUM");
    } finally {
      db.close();
    }
    return;
  }
  if (type === "sample_room_online") {
    sampleRoomOnline();
    return;
  }
  if (type === "shikimori_daily_sync") {
    const opted = getDb()
      .select()
      .from(users)
      .all()
      .filter((u) => u.shikimoriDailySync && u.shikimoriUsername?.trim());
    for (const u of opted) {
      try {
        await importShikimoriListsForUser(u.id, u.shikimoriUsername!.trim());
      } catch {
        /* skip user */
      }
    }
    return;
  }
  if (type === "abandoned_title_reminders") {
    const { userLists, notifications } = await import("@/lib/db/schema");
    const cutoff = new Date(Date.now() - 14 * 86400_000);
    const watching = getDb()
      .select()
      .from(userLists)
      .all()
      .filter((r) => r.status === "watching" && r.updatedAt < cutoff);
    for (const row of watching.slice(0, 200)) {
      try {
        getDb()
          .insert(notifications)
          .values({
            id: crypto.randomUUID(),
            userId: row.userId,
            type: "system",
            title: "Вы давно не смотрели",
            body: row.title,
            href: `/anime/${row.slug}`,
            dedupeKey: `abandoned:${row.userId}:${row.slug}`,
            readAt: null,
            createdAt: new Date(),
          })
          .run();
      } catch {
        /* dedupe */
      }
    }
    return;
  }
  if (type === "tg_channel_digest") {
    // MVP: channel digest uses TELEGRAM_CHANNEL_ID if set; otherwise no-op.
    const channel = process.env.TELEGRAM_CHANNEL_ID?.trim();
    if (!channel) return;
    const snap = readCatalogSnapshot();
    const top = (snap?.results || []).slice(0, 5);
    const text =
      "Онгоинги ChetMedia:\n" +
      top.map((c, i) => `${i + 1}. ${c.title || c.title_en || c.slug}`).join("\n");
    await sendTelegramMessage(channel, text);
    return;
  }
  if (type === "cleanup_expired") {
    const {
      cleanupExpiredAuthRows,
      FINISHED_JOBS_RETENTION_MS,
    } = await import("@/lib/jobs/cleanup-expired");
    const { sweepOrphanThreadUploads } = await import("@/lib/uploads/cleanup");
    cleanupExpiredAuthRows();
    sweepOrphanThreadUploads();
    pruneFinishedJobs({ olderThanMs: FINISHED_JOBS_RETENTION_MS });
    return;
  }
  throw new Error(`unknown_job:${type}`);
}

/**
 * Atomically claim a pending job (closes SELECT→UPDATE race across workers) and take a lease
 * on it. Returns attempts after claim, or null if another worker already took it.
 */
export function claimPendingJob(
  jobId: string,
  previousAttempts: number,
  now = new Date(),
): { attempts: number; workerId: string; leaseUntil: Date } | null {
  const workerId = getWorkerId();
  const leaseUntil = new Date(now.getTime() + JOB_LEASE_MS);
  const claimed = getDb()
    .update(backgroundJobs)
    .set({
      status: "running",
      startedAt: now,
      finishedAt: null,
      attempts: sql`${backgroundJobs.attempts} + 1`,
      workerId,
      leaseUntil,
    })
    .where(
      and(eq(backgroundJobs.id, jobId), eq(backgroundJobs.status, "pending")),
    )
    .run();
  if (!claimed.changes) return null;
  return { attempts: previousAttempts + 1, workerId, leaseUntil };
}

/** A `running` row whose lease ran out — its worker crashed or hung. */
function leaseExpired(now: Date) {
  const staleStart = new Date(now.getTime() - JOB_LEASE_MS);
  return and(
    eq(backgroundJobs.status, "running"),
    or(
      lte(backgroundJobs.leaseUntil, now),
      // Rows claimed before leases existed: fall back to startedAt age.
      and(isNull(backgroundJobs.leaseUntil), lte(backgroundJobs.startedAt, staleStart)),
      and(isNull(backgroundJobs.leaseUntil), isNull(backgroundJobs.startedAt)),
    ),
  );
}

/**
 * Recovery sweep: put `running` jobs with an expired lease back into the queue so a crashed
 * worker cannot strand them. Jobs that already burned their attempts go straight to `failed`.
 */
export function reclaimExpiredJobs(now = new Date()): {
  requeued: number;
  failed: number;
} {
  const db = getDb();
  // Exhausted first: afterwards only retryable rows are still `running`.
  const dead = db
    .update(backgroundJobs)
    .set({
      status: "failed",
      error: "lease_expired",
      finishedAt: now,
      leaseUntil: null,
      workerId: null,
    })
    .where(and(leaseExpired(now), gte(backgroundJobs.attempts, MAX_ATTEMPTS)))
    .run();
  const requeued = db
    .update(backgroundJobs)
    .set({
      status: "pending",
      error: "lease_expired",
      startedAt: null,
      finishedAt: null,
      scheduledAt: now,
      leaseUntil: null,
      workerId: null,
    })
    .where(and(leaseExpired(now), lt(backgroundJobs.attempts, MAX_ATTEMPTS)))
    .run();
  return { requeued: requeued.changes, failed: dead.changes };
}

/** Only the lease holder may finish a job; a reclaimed job belongs to another worker now. */
function ownedByWorker(jobId: string, workerId: string) {
  return and(
    eq(backgroundJobs.id, jobId),
    eq(backgroundJobs.status, "running"),
    eq(backgroundJobs.workerId, workerId),
  );
}

/**
 * Push `lease_until` forward while the owner is still running the job.
 * Returns false when the lease was lost (reclaimed / completed elsewhere).
 */
export function extendJobLease(
  jobId: string,
  workerId = getWorkerId(),
  now = new Date(),
): boolean {
  const leaseUntil = new Date(now.getTime() + JOB_LEASE_MS);
  const res = getDb()
    .update(backgroundJobs)
    .set({ leaseUntil })
    .where(ownedByWorker(jobId, workerId))
    .run();
  return res.changes > 0;
}

/** Periodic lease refresh around `runJob`; stop via the returned disposer. */
export function startLeaseHeartbeat(jobId: string, workerId: string): () => void {
  const tick = () => {
    if (!extendJobLease(jobId, workerId)) {
      clearInterval(timer);
    }
  };
  const timer = setInterval(tick, JOB_LEASE_HEARTBEAT_MS);
  // Do not keep the Node process alive solely for the heartbeat (cron oneshot / tests).
  timer.unref?.();
  return () => clearInterval(timer);
}

/** Mark a job done. Returns false when the lease was lost (do not report success). */
export function completeJob(jobId: string, workerId = getWorkerId()): boolean {
  const res = getDb()
    .update(backgroundJobs)
    .set({
      status: "done",
      finishedAt: new Date(),
      error: null,
      leaseUntil: null,
      workerId: null,
    })
    .where(ownedByWorker(jobId, workerId))
    .run();
  return res.changes > 0;
}

/**
 * Mark a job failed (or scheduled for retry). Returns false when the lease was lost, so a
 * reclaimed job keeps the state its new owner gave it.
 */
export function failJob(
  jobId: string,
  attempts: number,
  message: string,
  workerId = getWorkerId(),
): boolean {
  const giveUp = attempts >= MAX_ATTEMPTS;
  const res = getDb()
    .update(backgroundJobs)
    .set({
      status: giveUp ? "failed" : "pending",
      error: message,
      finishedAt: giveUp ? new Date() : null,
      // Keep the original schedule when giving up; back off before the next attempt.
      ...(giveUp
        ? {}
        : {
            scheduledAt: new Date(Date.now() + attempts * 30_000),
            startedAt: null,
          }),
      leaseUntil: null,
      workerId: null,
    })
    .where(ownedByWorker(jobId, workerId))
    .run();
  return res.changes > 0;
}

/** Process up to `limit` pending jobs. Safe to call from cron tick. */
export async function processJobQueue(limit = 2): Promise<{
  processed: number;
  done: number;
  failed: number;
  reclaimed: number;
  lost: number;
}> {
  const db = getDb();
  const now = new Date();
  // Crash recovery before picking work up, so stuck leases rejoin this same tick.
  const swept = reclaimExpiredJobs(now);
  const pending = db
    .select()
    .from(backgroundJobs)
    .where(
      and(eq(backgroundJobs.status, "pending"), lte(backgroundJobs.scheduledAt, now)),
    )
    .orderBy(asc(backgroundJobs.scheduledAt))
    .limit(limit)
    .all();

  let processed = 0;
  let done = 0;
  let failed = 0;
  let lost = 0;

  for (const job of pending) {
    const claim = claimPendingJob(job.id, job.attempts);
    if (!claim) continue;
    processed += 1;

    const stopHeartbeat = startLeaseHeartbeat(job.id, claim.workerId);
    try {
      // Handlers should stay safe if a job is ever retried (dedupe keys, snapshot refresh).
      await runJob(job.type);
      if (completeJob(job.id, claim.workerId)) done += 1;
      else lost += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : "job_failed";
      if (failJob(job.id, claim.attempts, message, claim.workerId)) failed += 1;
      else lost += 1;
    } finally {
      stopHeartbeat();
    }
  }

  return { processed, done, failed, reclaimed: swept.requeued, lost };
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

/** DLQ view: terminal failures, newest first. */
export function listFailedJobs(limit = 50) {
  return getDb()
    .select()
    .from(backgroundJobs)
    .where(eq(backgroundJobs.status, "failed"))
    .orderBy(desc(backgroundJobs.finishedAt))
    .limit(limit)
    .all();
}

/** Re-queue a failed job; payload and type are preserved. */
export function retryFailedJob(id: string): boolean {
  const now = new Date();
  const res = getDb()
    .update(backgroundJobs)
    .set({
      status: "pending",
      attempts: 0,
      error: null,
      scheduledAt: now,
      startedAt: null,
      finishedAt: null,
      leaseUntil: null,
      workerId: null,
    })
    .where(and(eq(backgroundJobs.id, id), eq(backgroundJobs.status, "failed")))
    .run();
  return res.changes > 0;
}

/** Drop old terminal rows (`done` / `failed`) to keep the queue table small. */
export function pruneFinishedJobs(opts: {
  olderThanMs: number;
  now?: Date;
}): number {
  const cutoff = new Date((opts.now ?? new Date()).getTime() - opts.olderThanMs);
  return getDb()
    .delete(backgroundJobs)
    .where(
      and(
        inArray(backgroundJobs.status, ["done", "failed"]),
        lt(backgroundJobs.finishedAt, cutoff),
      ),
    )
    .run().changes;
}
