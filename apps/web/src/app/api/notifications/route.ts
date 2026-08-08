import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { notifications } from "@/lib/db/schema";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }

  const url = new URL(req.url);
  const unreadOnly = url.searchParams.get("unread") === "1";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 30, 1), 50);

  const db = getDb();
  const rows = db
    .select()
    .from(notifications)
    .where(
      unreadOnly
        ? and(eq(notifications.userId, user.id), isNull(notifications.readAt))
        : eq(notifications.userId, user.id),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
    .all();

  const unreadRow = db
    .select({ n: sql<number>`count(*)` })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)))
    .get();

  return NextResponse.json({
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      href: r.href,
      readAt: r.readAt ? r.readAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
    unread: Number(unreadRow?.n ?? 0),
  });
}

type PatchBody = {
  action?: "read" | "read_all";
  id?: string;
};

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();

  if (body.action === "read_all") {
    db.update(notifications)
      .set({ readAt: now })
      .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)))
      .run();
    return NextResponse.json({ ok: true });
  }

  if (body.action === "read") {
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const row = db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)))
      .get();
    if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (!row.readAt) {
      db.update(notifications)
        .set({ readAt: now })
        .where(eq(notifications.id, id))
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "bad_request" }, { status: 400 });
}
