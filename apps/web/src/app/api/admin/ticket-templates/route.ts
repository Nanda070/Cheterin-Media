import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { supportReplyTemplates } from "@/lib/db/schema";

async function requireStaff() {
  const user = await getCurrentUser();
  if (!user?.canModerate || user.impersonating) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  const rows = getDb()
    .select()
    .from(supportReplyTemplates)
    .orderBy(desc(supportReplyTemplates.updatedAt))
    .limit(100)
    .all();
  return NextResponse.json({
    templates: rows.map((t) => ({
      id: t.id,
      title: t.title,
      body: t.body,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  let body: { title?: string; body?: string; id?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const title = String(body.title || "").trim();
  const text = String(body.body || "").trim();
  if (!title || !text) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const now = new Date();
  const db = getDb();
  const id = String(body.id || "").trim();
  if (id) {
    const existing = db
      .select()
      .from(supportReplyTemplates)
      .where(eq(supportReplyTemplates.id, id))
      .get();
    if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });
    db.update(supportReplyTemplates)
      .set({ title: title.slice(0, 120), body: text.slice(0, 2000), updatedAt: now })
      .where(eq(supportReplyTemplates.id, id))
      .run();
    return NextResponse.json({ ok: true, id });
  }
  const newId = crypto.randomUUID();
  db.insert(supportReplyTemplates)
    .values({
      id: newId,
      title: title.slice(0, 120),
      body: text.slice(0, 2000),
      createdBy: gate.user.id,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return NextResponse.json({ ok: true, id: newId });
}

export async function DELETE(req: Request) {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  const id = new URL(req.url).searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  getDb().delete(supportReplyTemplates).where(eq(supportReplyTemplates.id, id)).run();
  return NextResponse.json({ ok: true });
}
