import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { NextResponse } from "next/server";
import type { AdminCommentReport } from "@/lib/admin/types";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { commentReports, comments, users } from "@/lib/db/schema";

async function requireAdminApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function serialize(row: {
  id: string;
  commentId: string;
  commentBody: string;
  shikimoriId: number;
  commentAuthor: string;
  reporterUsername: string;
  reason: string | null;
  status: string;
  createdAt: Date;
  resolvedAt: Date | null;
}): AdminCommentReport {
  return {
    id: row.id,
    commentId: row.commentId,
    commentBody: row.commentBody,
    shikimoriId: row.shikimoriId,
    commentAuthor: row.commentAuthor,
    reporterUsername: row.reporterUsername,
    reason: row.reason,
    status: row.status === "dismissed" ? "dismissed" : "open",
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

function listReports(status: string | null) {
  const db = getDb();
  const author = alias(users, "comment_author");
  const reporter = alias(users, "reporter");

  const base = db
    .select({
      id: commentReports.id,
      commentId: commentReports.commentId,
      commentBody: comments.body,
      shikimoriId: comments.shikimoriId,
      commentAuthor: author.username,
      reporterUsername: reporter.username,
      reason: commentReports.reason,
      status: commentReports.status,
      createdAt: commentReports.createdAt,
      resolvedAt: commentReports.resolvedAt,
    })
    .from(commentReports)
    .innerJoin(comments, eq(commentReports.commentId, comments.id))
    .innerJoin(author, eq(comments.userId, author.id))
    .innerJoin(reporter, eq(commentReports.reporterId, reporter.id));

  if (status === "open" || status === "dismissed") {
    return base
      .where(eq(commentReports.status, status))
      .orderBy(desc(commentReports.createdAt))
      .all();
  }

  return base.orderBy(desc(commentReports.createdAt)).all();
}

export async function GET(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate) return gate.error;

  const status = new URL(req.url).searchParams.get("status") || "open";
  const rows = listReports(status);
  return NextResponse.json({ reports: rows.map(serialize) });
}

type PatchBody = {
  reportId?: string;
  action?: "dismiss" | "delete_comment";
};

export async function PATCH(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate) return gate.error;
  const admin = gate.user;

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const reportId = typeof body.reportId === "string" ? body.reportId.trim() : "";
  const action = body.action;
  if (!reportId || (action !== "dismiss" && action !== "delete_comment")) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const report = db
    .select()
    .from(commentReports)
    .where(eq(commentReports.id, reportId))
    .get();
  if (!report) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const now = new Date();

  if (action === "delete_comment") {
    db.delete(comments).where(eq(comments.id, report.commentId)).run();
    return NextResponse.json({ ok: true, deleted: true });
  }

  db.update(commentReports)
    .set({
      status: "dismissed",
      resolvedAt: now,
      resolvedBy: admin.id,
    })
    .where(eq(commentReports.id, reportId))
    .run();

  return NextResponse.json({ ok: true, dismissed: true });
}
