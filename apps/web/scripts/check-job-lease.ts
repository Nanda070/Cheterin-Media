/**
 * Invariants for background job leases / crash recovery (D4).
 * Runs against a throwaway SQLite file, so it is safe to run anywhere.
 * Usage (from apps/web): npx tsx scripts/check-job-lease.ts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-jobs-"));
  process.env.DATABASE_URL = `file:${path.join(tmpDir, "jobs.db").replace(/\\/g, "/")}`;
  // tg_channel_digest is a no-op without a channel → lets us exercise the real worker loop.
  delete process.env.TELEGRAM_CHANNEL_ID;

  const { eq } = await import("drizzle-orm");
  const { closeDb, getDb } = await import("../src/lib/db");
  const { backgroundJobs } = await import("../src/lib/db/schema");
  const {
    JOB_LEASE_MS,
    claimPendingJob,
    completeJob,
    enqueueJob,
    failJob,
    processJobQueue,
    reclaimExpiredJobs,
  } = await import("../src/lib/jobs/queue");

  const newJob = () => enqueueJob("tg_channel_digest");
  const job = (id: string) =>
    getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, id)).get()!;
  const patch = (id: string, values: Partial<typeof backgroundJobs.$inferInsert>) =>
    getDb().update(backgroundJobs).set(values).where(eq(backgroundJobs.id, id)).run();

  // --- claim takes a lease -------------------------------------------------
  const a = newJob();
  const claimA = claimPendingJob(a, 0);
  assert(claimA != null, "claim of pending job succeeds");
  assert(job(a).status === "running", "claimed job is running");
  assert(job(a).workerId === claimA!.workerId, "claim stores workerId");
  assert(
    (job(a).leaseUntil?.getTime() ?? 0) > Date.now(),
    "claim stores a lease in the future",
  );
  assert(claimPendingJob(a, 1) == null, "second worker cannot claim a running job");

  // --- fresh lease survives the sweep -------------------------------------
  assert(
    reclaimExpiredJobs().requeued === 0 && job(a).status === "running",
    "sweep leaves a live lease alone",
  );

  // --- expired lease returns to the queue ---------------------------------
  patch(a, { leaseUntil: new Date(Date.now() - 60_000) });
  const swept = reclaimExpiredJobs();
  assert(swept.requeued === 1 && swept.failed === 0, "expired lease is requeued, not failed");
  const afterSweep = job(a);
  assert(afterSweep.status === "pending", "expired running → pending");
  assert(afterSweep.workerId === null, "sweep clears workerId");
  assert(afterSweep.leaseUntil === null, "sweep clears leaseUntil");
  assert(afterSweep.attempts === 1, "sweep keeps the attempt count (retry budget)");
  assert(afterSweep.error === "lease_expired", "sweep records why the job came back");

  // --- crashed worker cannot complete a reclaimed job ---------------------
  const claimB = claimPendingJob(a, afterSweep.attempts);
  assert(claimB != null, "reclaimed job can be claimed again");
  assert(job(a).attempts === 2, "re-claim counts as another attempt");
  assert(
    completeJob(a, "stale-worker") === false && job(a).status === "running",
    "crashed worker's completion is rejected (conditional update)",
  );
  assert(
    failJob(a, 1, "boom", "stale-worker") === false && job(a).status === "running",
    "crashed worker's failure is rejected too",
  );
  assert(completeJob(a, claimB!.workerId) === true, "lease holder completes the job");
  assert(job(a).status === "done" && job(a).workerId === null, "completed job releases lease");
  assert(completeJob(a, claimB!.workerId) === false, "done job cannot be completed twice");

  // --- legacy rows without a lease column value --------------------------
  const legacy = newJob();
  patch(legacy, {
    status: "running",
    startedAt: new Date(Date.now() - JOB_LEASE_MS - 60_000),
    leaseUntil: null,
    workerId: null,
  });
  assert(
    reclaimExpiredJobs().requeued === 1 && job(legacy).status === "pending",
    "stale pre-lease running row is reclaimed via startedAt age",
  );

  // --- retry budget exhausted → failed, not requeued ---------------------
  const dead = newJob();
  patch(dead, {
    status: "running",
    attempts: 3,
    startedAt: new Date(Date.now() - 60_000),
    leaseUntil: new Date(Date.now() - 30_000),
    workerId: "gone",
  });
  const sweptDead = reclaimExpiredJobs();
  assert(
    sweptDead.failed === 1 && sweptDead.requeued === 0,
    "expired lease past MAX_ATTEMPTS is failed, not requeued",
  );
  assert(job(dead).status === "failed", "exhausted job ends as failed");
  assert(job(dead).finishedAt != null, "failed job gets finishedAt");

  // --- failure path keeps retrying with a released lease ------------------
  const retry = newJob();
  const claimRetry = claimPendingJob(retry, 0);
  assert(failJob(retry, 1, "transient") === true, "lease holder may fail its own job");
  const afterFail = job(retry);
  assert(afterFail.status === "pending", "first failure reschedules the job");
  assert(
    afterFail.workerId === null && afterFail.leaseUntil === null,
    "failed retry releases the lease",
  );
  assert(
    completeJob(retry, claimRetry!.workerId) === false,
    "a requeued job cannot be completed by the old holder",
  );

  // --- processJobQueue sweeps before it picks up work --------------------
  getDb().delete(backgroundJobs).run();
  const stuck = newJob();
  patch(stuck, {
    status: "running",
    attempts: 1,
    startedAt: new Date(Date.now() - 2 * JOB_LEASE_MS),
    leaseUntil: new Date(Date.now() - JOB_LEASE_MS),
    workerId: "crashed",
  });
  const result = await processJobQueue(3);
  assert(result.reclaimed === 1, "processJobQueue reports the recovery sweep");
  assert(result.processed === 1 && result.done === 1, "reclaimed job runs in the same tick");
  assert(result.lost === 0, "no lost completions in a single-worker tick");
  const finished = job(stuck);
  assert(finished.status === "done", "crash-stranded job finishes instead of hanging");
  assert(finished.attempts === 2, "recovered job spends one more attempt");
  assert(
    finished.workerId === null && finished.leaseUntil === null,
    "finished job holds no lease",
  );

  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  if (failed) {
    console.error(`\n${failed} invariant(s) failed`);
    process.exit(1);
  }
  console.log("\nall job lease invariants ok");
}

void main();
