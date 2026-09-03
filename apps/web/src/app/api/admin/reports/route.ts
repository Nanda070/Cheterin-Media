import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, canModerateUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  commentReports,
  comments,
  reports,
  threads,
  users,
} from "@/lib/db/schema";
import type { AdminUnifiedReport } from "@/lib/admin/types";
import { reasonLabel } from "@/lib/reports/reasons";

async function requireModeratorApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!canModerateUser(user)) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function listUnified(status: string | null): AdminUnifiedReport[] {
  const db = getDb();
  const base = db
    .select({
      id: reports.id,
      targetType: reports.targetType,
      targetId: reports.targetId,
      reporterId: reports.reporterId,
      reason: reports.reason,
      details: reports.details,
      status: reports.status,
      createdAt: reports.createdAt,
      resolvedAt: reports.resolvedAt,
      reporterUsername: users.username,
    })
    .from(reports)
    .leftJoin(users, eq(reports.reporterId, users.id));

  const rows =
    status === "open" || status === "dismissed" || status === "resolved"
      ? base
          .where(eq(reports.status, status))
          .orderBy(desc(reports.createdAt))
          .limit(200)
          .all()
      : base.orderBy(desc(reports.createdAt)).limit(200).all();

  return rows.map((r) => {
    let preview = r.targetId;
    let href: string | null = null;
    const targetType = r.targetType as AdminUnifiedReport["targetType"];

    if (targetType === "comment") {
      const c = db.select().from(comments).where(eq(comments.id, r.targetId)).get();
      preview = c?.body?.slice(0, 200) || "(комментарий удалён)";
      href = c ? `/anime/${c.slug || c.shikimoriId}` : null;
    } else if (targetType === "thread") {
      const t = db.select().from(threads).where(eq(threads.publicId, r.targetId)).get();
      preview = t?.title || r.targetId;
      href = `/threads/${encodeURIComponent(r.targetId)}`;
    }

    const st =
      r.status === "dismissed"
        ? "dismissed"
        : r.status === "resolved"
          ? "resolved"
          : "open";

    return {
      id: r.id,
      targetType,
      targetId: r.targetId,
      preview,
      href,
      reporterUsername: r.reporterUsername,
      reason: r.reason,
      reasonLabel: reasonLabel(r.reason),
      details: r.details,
      status: st,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    };
  });
}

/** Also surface legacy open comment_reports not yet in unified table. */
function listLegacyComments(status: string | null): AdminUnifiedReport[] {
  if (status && status !== "open" && status !== "all") return [];
  const db = getDb();
  const rows = db
    .select({
      id: commentReports.id,
      commentId: commentReports.commentId,
      reason: commentReports.reason,
      status: commentReports.status,
      createdAt: commentReports.createdAt,
      resolvedAt: commentReports.resolvedAt,
      body: comments.body,
      slug: comments.slug,
      shikimoriId: comments.shikimoriId,
      reporterUsername: users.username,
    })
    .from(commentReports)
    .innerJoin(comments, eq(commentReports.commentId, comments.id))
    .innerJoin(users, eq(commentReports.reporterId, users.id))
    .where(eq(commentReports.status, "open"))
    .orderBy(desc(commentReports.createdAt))
    .limit(100)
    .all();

  return rows.map((r) => ({
    id: `legacy:${r.id}`,
    targetType: "comment" as const,
    targetId: r.commentId,
    preview: r.body.slice(0, 200),
    href: `/anime/${r.slug || r.shikimoriId}`,
    reporterUsername: r.reporterUsername,
    reason: r.reason || "other",
    reasonLabel: r.reason || "Жалоба",
    details: null,
    status: "open" as const,
    createdAt: r.createdAt.toISOString(),
    resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    legacy: true,
  }));
}

export async function GET(req: Request) {
  const gate = await requireModeratorApi();
  if ("error" in gate) return gate.error;

  const status = new URL(req.url).searchParams.get("status") || "open";
  const unified = listUnified(status === "all" ? null : status);
  const legacy =
    status === "open" || status === "all" ? listLegacyComments(status) : [];
  const seen = new Set(unified.map((u) => `${u.targetType}:${u.targetId}`));
  const merged = [
    ...unified,
    ...legacy.filter((l) => !seen.has(`${l.targetType}:${l.targetId}`)),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return NextResponse.json({ reports: merged });
}

type PatchBody = {
  reportId?: string;
  ids?: string[];
  action?: "dismiss" | "resolve" | "hide_content" | "delete_comment";
  reason?: string;
};

function applyReportAction(
  reportId: string,
  action: NonNullable<PatchBody["action"]>,
  adminId: string,
): { ok: true; status?: string; deleted?: boolean; resolved?: boolean; hidden?: boolean; dismissed?: boolean } | { error: "not_found" } {
  const db = getDb();
  const now = new Date();

  if (reportId.startsWith("legacy:")) {
    const legacyId = reportId.slice("legacy:".length);
    const report = db
      .select()
      .from(commentReports)
      .where(eq(commentReports.id, legacyId))
      .get();
    if (!report) return { error: "not_found" };

    if (action === "delete_comment" || action === "hide_content") {
      db.delete(comments).where(eq(comments.id, report.commentId)).run();
      return { ok: true, deleted: true };
    }

    db.update(commentReports)
      .set({
        status: "dismissed",
        resolvedAt: now,
        resolvedBy: adminId,
      })
      .where(eq(commentReports.id, legacyId))
      .run();
    return { ok: true, dismissed: true };
  }

  const report = db.select().from(reports).where(eq(reports.id, reportId)).get();
  if (!report) return { error: "not_found" };

  if (action === "hide_content" || action === "delete_comment") {
    if (report.targetType === "comment") {
      db.delete(comments).where(eq(comments.id, report.targetId)).run();
    } else if (report.targetType === "thread") {
      db.update(threads)
        .set({ status: "hidden" })
        .where(eq(threads.publicId, report.targetId))
        .run();
    }

    db.update(reports)
      .set({
        status: "resolved",
        resolvedAt: now,
        resolvedBy: adminId,
      })
      .where(eq(reports.id, reportId))
      .run();

    if (report.targetType === "comment" && report.reporterId) {
      db.update(commentReports)
        .set({
          status: "dismissed",
          resolvedAt: now,
          resolvedBy: adminId,
        })
        .where(
          and(
            eq(commentReports.commentId, report.targetId),
            eq(commentReports.reporterId, report.reporterId),
          ),
        )
        .run();
    }

    return { ok: true, resolved: true, hidden: true };
  }

  const nextStatus = action === "resolve" ? "resolved" : "dismissed";
  db.update(reports)
    .set({
      status: nextStatus,
      resolvedAt: now,
      resolvedBy: adminId,
    })
    .where(eq(reports.id, reportId))
    .run();

  return { ok: true, status: nextStatus };
}

export async function PATCH(req: Request) {
  const gate = await requireModeratorApi();
  if ("error" in gate) return gate.error;
  const admin = gate.user;

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const action = body.action;
  if (
    action !== "dismiss" &&
    action !== "resolve" &&
    action !== "hide_content" &&
    action !== "delete_comment"
  ) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const bulkIds = Array.isArray(body.ids)
    ? body.ids.map((x) => String(x).trim()).filter(Boolean)
    : [];
  if (bulkIds.length > 0) {
    let done = 0;
    let failed = 0;
    for (const id of bulkIds.slice(0, 100)) {
      const result = applyReportAction(id, action, admin.id);
      if ("error" in result) failed += 1;
      else done += 1;
    }
    return NextResponse.json({ ok: true, done, failed, reason: body.reason || null });
  }

  const reportId = typeof body.reportId === "string" ? body.reportId.trim() : "";
  if (!reportId) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const result = applyReportAction(reportId, action, admin.id);
  if ("error" in result) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json(result);
}
