import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  enqueueJob,
  listFailedJobs,
  listRecentJobs,
  pruneFinishedJobs,
  retryFailedJob,
  type JobType,
} from "@/lib/jobs/queue";
import { FINISHED_JOBS_RETENTION_MS } from "@/lib/jobs/cleanup-expired";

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

export async function GET(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  const status = new URL(req.url).searchParams.get("status");
  if (status === "failed") {
    return NextResponse.json({ jobs: listFailedJobs() });
  }

  return NextResponse.json({ jobs: listRecentJobs() });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: { type?: string; action?: string; id?: string };
  try {
    body = (await req.json()) as { type?: string; action?: string; id?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const action = (body.action || "").trim();
  if (action === "retry") {
    const id = (body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "missing_id" }, { status: 400 });
    }
    const ok = retryFailedJob(id);
    if (!ok) {
      return NextResponse.json({ error: "not_found_or_not_failed" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id });
  }

  if (action === "prune") {
    const deleted = pruneFinishedJobs({ olderThanMs: FINISHED_JOBS_RETENTION_MS });
    return NextResponse.json({ ok: true, deleted });
  }

  const type = (body.type || "").trim() as JobType;
  if (!VALID_TYPES.has(type)) {
    return NextResponse.json({ error: "unknown_job" }, { status: 400 });
  }

  const id = enqueueJob(type);
  return NextResponse.json({ ok: true, id });
}
