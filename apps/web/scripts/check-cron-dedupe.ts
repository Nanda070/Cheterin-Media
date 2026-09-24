/**
 * D5 — cron job dedupe invariants.
 *
 * Covers:
 *  - enqueueJob "active" dedupe: a repeat enqueue while the prior pending/running job of the
 *    same type+dedupeKey still exists is a no-op; it frees up once that job finishes.
 *  - enqueueJob "any" dedupe (daily jobs): blocked for the rest of the period even after the
 *    first run of the period already completed.
 *  - DB-level unique index catches a raw concurrent-insert race for the same active key.
 *  - cron route `enqueueCronJobs`: a tick fired again ~10m later does not duplicate
 *    `notify_new_episodes` / `sample_room_online`; the once-daily jobs are hour-gated.
 *
 * Usage (from apps/web): npx tsx scripts/check-cron-dedupe.ts
 * Uses a throwaway temp sqlite file — never touches the real dev/prod DB.
 */
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATABASE_URL = `file:${join(
  mkdtempSync(join(tmpdir(), "chetmedia-cron-dedupe-")),
  "test.db",
).replace(/\\/g, "/")}`;

/* eslint-disable import/first -- DATABASE_URL must be set before the first getDb() call. */
import { eq } from "drizzle-orm";
import { getDb } from "../src/lib/db";
import { backgroundJobs } from "../src/lib/db/schema";
import { enqueueJob } from "../src/lib/jobs/queue";
import { enqueueCronJobs } from "../src/lib/jobs/cron";
import { moscowDateKey } from "../src/lib/jobs/cron";
/* eslint-enable import/first */

let failed = 0;
function assert(cond: unknown, msg: string): void {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function jobsOf(type: string, dedupeKey?: string) {
  return getDb()
    .select()
    .from(backgroundJobs)
    .all()
    .filter((r) => r.type === type && (dedupeKey === undefined || r.dedupeKey === dedupeKey));
}

function markDone(id: string) {
  getDb()
    .update(backgroundJobs)
    .set({ status: "done", finishedAt: new Date() })
    .where(eq(backgroundJobs.id, id))
    .run();
}

function resetJobs() {
  getDb().delete(backgroundJobs).run();
}

function main() {
  // --- 1. active-scope dedupe: repeat tick while prior job still pending is a no-op ---
  const id1 = enqueueJob("notify_new_episodes", null, new Date(), {
    dedupeKey: "notify_new_episodes",
  });
  assert(typeof id1 === "string", "first active-dedupe enqueue returns an id");
  const id2 = enqueueJob("notify_new_episodes", null, new Date(), {
    dedupeKey: "notify_new_episodes",
  });
  assert(id2 === null, "second active-dedupe enqueue while pending is skipped (returns null)");
  assert(jobsOf("notify_new_episodes").length === 1, "only one notify_new_episodes row exists");

  // Once the job finishes, the dedupe key frees up for the next tick.
  markDone(id1!);
  const id3 = enqueueJob("notify_new_episodes", null, new Date(), {
    dedupeKey: "notify_new_episodes",
  });
  assert(typeof id3 === "string", "active-dedupe allows a new enqueue once prior job is done");
  assert(jobsOf("notify_new_episodes").length === 2, "second run created a new row (done + pending)");

  // --- 2. any-scope dedupe (daily jobs): blocked for the rest of the period even after done ---
  const dayKey = "db_vacuum:2026-09-23";
  const d1 = enqueueJob("db_vacuum", null, new Date(), { dedupeKey: dayKey, dedupeScope: "any" });
  assert(typeof d1 === "string", "first any-dedupe (daily) enqueue returns an id");
  markDone(d1!);
  const d2 = enqueueJob("db_vacuum", null, new Date(), { dedupeKey: dayKey, dedupeScope: "any" });
  assert(d2 === null, "any-dedupe blocks re-enqueue for the same period even after completion");
  assert(jobsOf("db_vacuum", dayKey).length === 1, "still only one db_vacuum row for that day key");

  // A different period key is unaffected.
  const d3 = enqueueJob("db_vacuum", null, new Date(), {
    dedupeKey: "db_vacuum:2026-09-24",
    dedupeScope: "any",
  });
  assert(typeof d3 === "string", "any-dedupe allows enqueue under a different period key");

  // --- 3. DB-level unique index catches a raw race (two concurrent inserts, same active key) ---
  const raceKey = "sample_room_online";
  const r1 = enqueueJob("sample_room_online", null, new Date(), { dedupeKey: raceKey });
  assert(typeof r1 === "string", "race setup: first sample_room_online enqueued");
  let raceThrew = false;
  try {
    getDb()
      .insert(backgroundJobs)
      .values({
        id: randomUUID(),
        type: "sample_room_online",
        payload: null,
        status: "pending",
        attempts: 0,
        error: null,
        dedupeKey: raceKey,
        scheduledAt: new Date(),
        startedAt: null,
        finishedAt: null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    raceThrew = true;
  }
  assert(
    raceThrew,
    "DB unique index rejects a second active pending/running row with same type+dedupeKey",
  );
  assert(
    jobsOf("sample_room_online", raceKey).filter(
      (r) => r.status === "pending" || r.status === "running",
    ).length === 1,
    "at most one active sample_room_online row per dedupeKey",
  );

  // --- 4. cron tick: repeat call ~10 minutes later does not duplicate periodic/daily jobs ---
  resetJobs();
  const now4am = new Date(`${moscowDateKey()}T04:30:00+03:00`);
  const firstTick = enqueueCronJobs(now4am);
  assert(
    firstTick.includes("notify_new_episodes") && firstTick.includes("sample_room_online"),
    "first cron tick enqueues both periodic jobs",
  );
  assert(
    firstTick.includes("db_vacuum") &&
      firstTick.includes("shikimori_daily_sync") &&
      firstTick.includes("cleanup_expired"),
    "first cron tick inside hour-4 window enqueues the daily jobs",
  );

  const secondTick = enqueueCronJobs(new Date(now4am.getTime() + 10 * 60_000));
  assert(
    secondTick.length === 0,
    "repeat tick 10 minutes later enqueues nothing (all still pending/running)",
  );

  // Processing (simulated) frees the periodic jobs for the next tick, but the daily jobs stay
  // gated for the rest of the hour-4 window because they keep the same day-scoped dedupeKey.
  for (const row of jobsOf("notify_new_episodes")) markDone(row.id);
  for (const row of jobsOf("sample_room_online")) markDone(row.id);
  const thirdTick = enqueueCronJobs(new Date(now4am.getTime() + 20 * 60_000));
  assert(
    thirdTick.includes("notify_new_episodes") && thirdTick.includes("sample_room_online"),
    "periodic jobs re-enqueue on the next tick once the prior run completed",
  );
  assert(
    !thirdTick.includes("db_vacuum") &&
      !thirdTick.includes("shikimori_daily_sync") &&
      !thirdTick.includes("cleanup_expired"),
    "daily jobs stay gated for the rest of the day even though the first run already finished",
  );

  // --- 5. outside the daily hour window, daily jobs never enqueue ---
  const noonTick = enqueueCronJobs(new Date(`${moscowDateKey()}T12:00:00+03:00`));
  assert(
    !noonTick.includes("db_vacuum") && !noonTick.includes("notify_digest"),
    "daily jobs are gated to their hour window",
  );

  // --- 6. notify_digest (hour 10) has the same once-per-day gating ---
  resetJobs();
  const tenAm = new Date(`${moscowDateKey()}T10:05:00+03:00`);
  const digestTick1 = enqueueCronJobs(tenAm);
  assert(digestTick1.includes("notify_digest"), "hour-10 tick enqueues notify_digest");
  const digestTick2 = enqueueCronJobs(new Date(tenAm.getTime() + 10 * 60_000));
  assert(
    !digestTick2.includes("notify_digest"),
    "repeat hour-10 tick does not duplicate notify_digest",
  );

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall cron dedupe checks passed");
}

main();
