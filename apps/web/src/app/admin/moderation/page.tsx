import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { AdminModerationPanel } from "@/components/admin-moderation-panel";
import { AdminNav } from "@/components/admin-nav";
import type { AdminCommentReport } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { commentReports, comments, users } from "@/lib/db/schema";

export const metadata = { title: "Модерация" };

function loadOpenReports(): AdminCommentReport[] {
  const db = getDb();
  const author = alias(users, "comment_author");
  const reporter = alias(users, "reporter");

  const rows = db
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
    .innerJoin(reporter, eq(commentReports.reporterId, reporter.id))
    .where(eq(commentReports.status, "open"))
    .orderBy(desc(commentReports.createdAt))
    .all();

  return rows.map((r) => ({
    id: r.id,
    commentId: r.commentId,
    commentBody: r.commentBody,
    shikimoriId: r.shikimoriId,
    commentAuthor: r.commentAuthor,
    reporterUsername: r.reporterUsername,
    reason: r.reason,
    status: r.status === "dismissed" ? "dismissed" : "open",
    createdAt: r.createdAt.toISOString(),
    resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
  }));
}

export default async function AdminModerationPage() {
  const me = await requireAdmin();
  const reports = loadOpenReports();

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Жалобы на комментарии · @{me.username}
      </p>
      <AdminNav active="moderation" />
      <AdminModerationPanel initialReports={reports} />
    </div>
  );
}
