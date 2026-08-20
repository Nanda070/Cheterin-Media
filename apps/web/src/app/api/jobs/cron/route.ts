import { NextResponse } from "next/server";
import { enqueueJob, processJobQueue } from "@/lib/jobs/queue";

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

/** Protected scheduler tick for production systemd timer/crontab. */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  enqueueJob("notify_new_episodes");
  const result = await processJobQueue(3);
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: Request) {
  return GET(req);
}
