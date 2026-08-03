import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { comments, users } from "@/lib/db/schema";

export async function GET(req: Request) {
  const shikimoriId = Number(new URL(req.url).searchParams.get("shikimoriId"));
  if (!shikimoriId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const rows = getDb()
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      username: users.username,
      displayName: users.displayName,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .where(eq(comments.shikimoriId, shikimoriId))
    .orderBy(desc(comments.createdAt))
    .all();

  return NextResponse.json({ items: rows });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as { shikimoriId: number; body: string };
  const text = (body.body || "").trim();
  if (!body.shikimoriId || text.length < 2 || text.length > 2000) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  getDb()
    .insert(comments)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      shikimoriId: body.shikimoriId,
      body: text,
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true });
}
