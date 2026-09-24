import { NextResponse } from "next/server";
import { processJobQueue } from "@/lib/jobs/queue";
import { enqueueCronJobs } from "@/lib/jobs/cron";

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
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
