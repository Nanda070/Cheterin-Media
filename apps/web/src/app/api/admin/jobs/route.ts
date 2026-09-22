import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enqueueJob, listRecentJobs, type JobType } from "@/lib/jobs/queue";

const VALID_TYPES = new Set<JobType>([
  "catalog_refresh",
  "catalog_warmup",
  "resolve_warmup",
  "notify_new_episodes",
  "db_vacuum",
  "notify_digest",
  "cleanup_expired",
]);

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  return NextResponse.json({ jobs: listRecentJobs() });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: { type?: string };
  try {
    body = (await req.json()) as { type?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const type = (body.type || "").trim() as JobType;
  if (!VALID_TYPES.has(type)) {
    return NextResponse.json({ error: "unknown_job" }, { status: 400 });
  }

  const id = enqueueJob(type);
  return NextResponse.json({ ok: true, id });
}
