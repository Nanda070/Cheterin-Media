import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { supportReplyTemplates } from "@/lib/db/schema";
import {
  adminTicketTemplatesDeleteQuerySchema,
  adminTicketTemplatesPostBodySchema,
  parseJsonBody,
  parseSearchParams,
} from "@/lib/validation";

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
  const parsed = await parseJsonBody(req, adminTicketTemplatesPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const title = body.title.trim();
  const text = body.body.trim();
  const now = new Date();
  const db = getDb();
  const id = (body.id || "").trim();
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
  const query = parseSearchParams(req.url, adminTicketTemplatesDeleteQuerySchema);
  if (!query.ok) return query.response;
  getDb()
    .delete(supportReplyTemplates)
    .where(eq(supportReplyTemplates.id, query.data.id))
    .run();
  return NextResponse.json({ ok: true });
}
