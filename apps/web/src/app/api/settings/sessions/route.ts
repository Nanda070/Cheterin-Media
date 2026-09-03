import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  destroyAllSessions,
  getCurrentUser,
} from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { sessions } from "@/lib/db/schema";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  const cookieStore = await cookies();
  const currentId = cookieStore.get(SESSION_COOKIE)?.value || user.sessionId;

  const rows = getDb()
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ip: sessions.ip,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .where(eq(sessions.userId, user.id))
    .orderBy(desc(sessions.lastSeenAt), desc(sessions.createdAt))
    .all();

  return NextResponse.json({
    sessions: rows.map((row) => ({
      id: row.id,
      userAgent: row.userAgent,
      ip: row.ip,
      createdAt: row.createdAt,
      lastSeenAt: row.lastSeenAt,
      current: row.id === currentId,
    })),
  });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: { all?: boolean; id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const cookieStore = await cookies();
  const currentId = cookieStore.get(SESSION_COOKIE)?.value || user.sessionId;

  if (body.all) {
    destroyAllSessions(user.id, { keepSessionId: currentId });
    return NextResponse.json({ ok: true, mode: "others" });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  if (id === currentId) {
    return NextResponse.json({ error: "cannot_delete_current" }, { status: 400 });
  }

  const row = db
    .select({ id: sessions.id })
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, user.id)))
    .get();

  if (!row) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  db.delete(sessions).where(eq(sessions.id, id)).run();
  return NextResponse.json({ ok: true, mode: "one" });
}
