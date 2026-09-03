import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { supportTickets } from "@/lib/db/schema";

function publicId() {
  return `t${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }
  const rows = getDb()
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.userId, user.id))
    .orderBy(desc(supportTickets.createdAt))
    .limit(50)
    .all();
  return NextResponse.json({
    tickets: rows.map((t) => ({
      id: t.id,
      publicId: t.publicId,
      subject: t.subject,
      body: t.body,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: { subject?: string; body?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const subject = String(body.subject || "").trim().slice(0, 160);
  const text = String(body.body || "").trim().slice(0, 4000);
  if (subject.length < 3 || text.length < 10) {
    return NextResponse.json({ error: "too_short" }, { status: 400 });
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const pid = publicId();
  getDb()
    .insert(supportTickets)
    .values({
      id,
      publicId: pid,
      userId: user.id,
      subject,
      body: text,
      status: "open",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return NextResponse.json({ ok: true, id, publicId: pid });
}
