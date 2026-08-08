import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { commentReports, comments } from "@/lib/db/schema";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { createReport } from "@/lib/reports/create";
import { isReportReason } from "@/lib/reports/reasons";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  if (
    !allowRateLimit(`reports:${user.id}`, { max: 15, windowMs: 10 * 60 * 1000 }) ||
    !allowRateLimit(`reports:ip:${clientIpFromHeaders(req)}`, {
      max: 40,
      windowMs: 10 * 60 * 1000,
    })
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
      { status: 429 },
    );
  }

  let body: { commentId?: string; reason?: string; details?: string };
  try {
    body = (await req.json()) as { commentId?: string; reason?: string; details?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";
  if (!commentId) {
    return NextResponse.json({ error: "comment_required" }, { status: 400 });
  }

  const reasonRaw =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  const reasonId = isReportReason(reasonRaw) ? reasonRaw : "other";
  const details =
    typeof body.details === "string"
      ? body.details.trim().slice(0, 500)
      : reasonRaw && !isReportReason(reasonRaw)
        ? reasonRaw
        : null;

  const unified = createReport({
    targetType: "comment",
    targetId: commentId,
    reporterId: user.id,
    reason: reasonId,
    details,
  });
  if (!unified.ok) {
    return NextResponse.json(
      { error: unified.error, message: unified.message },
      { status: unified.status },
    );
  }

  // Dual-write legacy table for older admin tooling.
  const db = getDb();
  const comment = db.select().from(comments).where(eq(comments.id, commentId)).get();
  if (comment) {
    const existing = db
      .select()
      .from(commentReports)
      .where(
        and(
          eq(commentReports.commentId, commentId),
          eq(commentReports.reporterId, user.id),
        ),
      )
      .get();
    if (existing) {
      if (existing.status !== "open") {
        db.update(commentReports)
          .set({
            status: "open",
            reason: details || reasonId,
            createdAt: new Date(),
            resolvedAt: null,
            resolvedBy: null,
          })
          .where(eq(commentReports.id, existing.id))
          .run();
      }
    } else {
      db.insert(commentReports)
        .values({
          id: crypto.randomUUID(),
          commentId,
          reporterId: user.id,
          reason: details || reasonId,
          status: "open",
          createdAt: new Date(),
          resolvedAt: null,
          resolvedBy: null,
        })
        .run();
    }
  }

  return NextResponse.json({
    ok: true,
    id: unified.id,
    already: unified.already || false,
  });
}
