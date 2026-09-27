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
import {
  adminJobsGetQuerySchema,
  adminJobsPostBodySchema,
  parseJsonBody,
  parseSearchParams,
} from "@/lib/validation";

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

  const query = parseSearchParams(req.url, adminJobsGetQuerySchema);
  if (!query.ok) return query.response;
  if (query.data.status === "failed") {
    return NextResponse.json({ jobs: listFailedJobs() });
  }

  return NextResponse.json({ jobs: listRecentJobs() });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  const parsed = await parseJsonBody(req, adminJobsPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  if (body.action === "retry") {
    const id = body.id?.trim();
    if (!id) {
      return NextResponse.json({ error: "id_required" }, { status: 400 });
    }
    const ok = retryFailedJob(id);
    if (!ok) {
      return NextResponse.json({ error: "not_found_or_not_failed" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id });
  }

  if ("action" in body && body.action === "prune") {
    const deleted = pruneFinishedJobs({ olderThanMs: FINISHED_JOBS_RETENTION_MS });
    return NextResponse.json({ ok: true, deleted });
  }

  if (!("type" in body) || !body.type) {
    return NextResponse.json({ error: "unknown_job" }, { status: 400 });
  }

  const id = enqueueJob(body.type as JobType);
  return NextResponse.json({ ok: true, id });
}
