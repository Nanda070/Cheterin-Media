import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { commentReports, comments } from "@/lib/db/schema";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  let body: { commentId?: string; reason?: string };
  try {
    body = (await req.json()) as { commentId?: string; reason?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";
  if (!commentId) {
    return NextResponse.json({ error: "comment_required" }, { status: 400 });
  }

  const reason =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 300) || null : null;

  const db = getDb();
  const comment = db.select().from(comments).where(eq(comments.id, commentId)).get();
  if (!comment) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (comment.userId === user.id) {
    return NextResponse.json(
      { error: "cannot_report_own", message: "Нельзя пожаловаться на свой комментарий" },
      { status: 400 },
    );
  }

  const existing = db
    .select()
    .from(commentReports)
    .where(
      and(eq(commentReports.commentId, commentId), eq(commentReports.reporterId, user.id)),
    )
    .get();

  if (existing) {
    if (existing.status === "open") {
      return NextResponse.json({ ok: true, already: true });
    }
    db.update(commentReports)
      .set({
        status: "open",
        reason,
        createdAt: new Date(),
        resolvedAt: null,
        resolvedBy: null,
      })
      .where(eq(commentReports.id, existing.id))
      .run();
    return NextResponse.json({ ok: true, id: existing.id });
  }

  const id = crypto.randomUUID();
  db.insert(commentReports)
    .values({
      id,
      commentId,
      reporterId: user.id,
      reason,
      status: "open",
      createdAt: new Date(),
      resolvedAt: null,
      resolvedBy: null,
    })
    .run();

  return NextResponse.json({ ok: true, id });
}
