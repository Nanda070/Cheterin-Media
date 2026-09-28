import { NextResponse } from "next/server";
import { processJobQueue } from "@/lib/jobs/queue";
import { enqueueCronJobs } from "@/lib/jobs/cron";
import { isCronRequestAuthorized } from "@/lib/jobs/cron-auth";
import { withApiErrorBoundary } from "@/lib/observability";

function authorized(req: Request) {
  return isCronRequestAuthorized(req);
}

/** Protected scheduler tick for production systemd timer/crontab. */
export const GET = withApiErrorBoundary("/api/jobs/cron", async (req) => {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const enqueued = enqueueCronJobs();
  const result = await processJobQueue(3);
  return NextResponse.json({ ok: true, enqueued, ...result });
});

export const POST = withApiErrorBoundary("/api/jobs/cron", async (req) => GET(req));
