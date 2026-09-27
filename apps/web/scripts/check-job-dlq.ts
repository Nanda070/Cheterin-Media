/**
 * Invariants for failed-job DLQ helpers (list / retry / prune).
 * Usage (from apps/web): npx tsx scripts/check-job-dlq.ts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-dlq-"));
  process.env.DATABASE_URL = `file:${path.join(tmpDir, "jobs.db").replace(/\\/g, "/")}`;

  const { eq } = await import("drizzle-orm");
  const { closeDb, getDb } = await import("../src/lib/db");
  const { backgroundJobs } = await import("../src/lib/db/schema");
  const {
    enqueueJob,
    failJob,
    listFailedJobs,
    pruneFinishedJobs,
    retryFailedJob,
  } = await import("../src/lib/jobs/queue");
  const { FINISHED_JOBS_RETENTION_MS } = await import("../src/lib/jobs/cleanup-expired");

  const routePath = path.join(scriptDir, "../src/app/api/admin/jobs/route.ts");
  const routeSrc = fs.readFileSync(routePath, "utf8");
  assert(/listFailedJobs/.test(routeSrc), "admin jobs route imports listFailedJobs");
  assert(/retryFailedJob/.test(routeSrc), "admin jobs route imports retryFailedJob");
  assert(/status=failed|status === \"failed\"/.test(routeSrc), "admin GET supports failed filter");
  assert(/action.*retry|\"retry\"/.test(routeSrc), "admin POST supports retry action");

  const job = (id: string) =>
    getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, id)).get()!;
  const patch = (id: string, values: Partial<typeof backgroundJobs.$inferInsert>) =>
    getDb().update(backgroundJobs).set(values).where(eq(backgroundJobs.id, id)).run();

  const id = enqueueJob("tg_channel_digest");
  assert(id != null, "enqueue succeeds");

  patch(id!, {
    status: "running",
    attempts: 3,
    workerId: "w-test",
    startedAt: new Date(),
  });
  assert(failJob(id!, 3, "boom", "w-test") === true, "failJob marks terminal failure");
  assert(job(id!).status === "failed", "job is failed");
  assert(job(id!).error === "boom", "error preserved for DLQ");

  const listed = listFailedJobs(10);
  assert(listed.some((j) => j.id === id), "listFailedJobs includes failed row");
  assert(listed[0]!.id === id, "listFailedJobs orders by finished_at desc");

  assert(retryFailedJob(id!) === true, "retryFailedJob succeeds on failed row");
  const retried = job(id!);
  assert(retried.status === "pending", "retry → pending");
  assert(retried.attempts === 0, "retry resets attempts");
  assert(retried.error === null, "retry clears error");
  assert(retried.finishedAt === null, "retry clears finishedAt");
  assert(retried.scheduledAt != null, "retry sets scheduledAt");

  assert(retryFailedJob(id!) === false, "retry on pending job is rejected");

  patch(id!, {
    status: "failed",
    finishedAt: new Date(Date.now() - FINISHED_JOBS_RETENTION_MS - 86_400_000),
    error: "old",
  });
  const oldDone = enqueueJob("tg_channel_digest");
  patch(oldDone!, {
    status: "done",
    finishedAt: new Date(Date.now() - FINISHED_JOBS_RETENTION_MS - 86_400_000),
  });
  const freshFail = enqueueJob("tg_channel_digest");
  patch(freshFail!, {
    status: "failed",
    finishedAt: new Date(),
    error: "fresh",
  });

  const pruned = pruneFinishedJobs({ olderThanMs: FINISHED_JOBS_RETENTION_MS });
  assert(pruned >= 2, "prune removes old done/failed rows");
  assert(
    !getDb().select().from(backgroundJobs).where(eq(backgroundJobs.id, id!)).get(),
    "old failed row pruned",
  );
  assert(job(freshFail!).status === "failed", "recent failed row kept");

  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  if (failed) {
    console.error(`\n${failed} invariant(s) failed`);
    process.exit(1);
  }
  console.log("\nall job DLQ invariants ok");
}

void main();
