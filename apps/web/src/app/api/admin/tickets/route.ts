import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { supportTickets, users } from "@/lib/db/schema";

const STATUSES = new Set(["open", "in_progress", "resolved", "closed"]);

async function requireStaff() {
  const user = await getCurrentUser();
  if (!user?.canModerate) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  if (user.impersonating) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  const db = getDb();
  const rows = db
    .select({
      ticket: supportTickets,
      username: users.username,
      email: users.email,
    })
    .from(supportTickets)
    .leftJoin(users, eq(supportTickets.userId, users.id))
    .orderBy(desc(supportTickets.createdAt))
    .limit(200)
    .all();

  return NextResponse.json({
    tickets: rows.map(({ ticket: t, username, email }) => ({
      id: t.id,
      publicId: t.publicId,
      userId: t.userId,
      username: username || "—",
      email: email || "",
      subject: t.subject,
      body: t.body,
      status: t.status,
      adminNote: t.adminNote,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
}

export async function PATCH(req: Request) {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  let body: { id?: string; ids?: string[]; status?: string; adminNote?: string; reason?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const bulkIds = Array.isArray(body.ids)
    ? body.ids.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const status = String(body.status || "").trim();
  if (!STATUSES.has(status)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const ids = bulkIds.length ? bulkIds.slice(0, 100) : [String(body.id || "").trim()].filter(Boolean);
  if (!ids.length) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const now = new Date();
  const note =
    typeof body.adminNote === "string"
      ? body.adminNote.slice(0, 2000)
      : typeof body.reason === "string"
        ? body.reason.slice(0, 2000)
        : undefined;

  for (const id of ids) {
    const patch: {
      status: string;
      updatedAt: Date;
      resolvedBy?: string;
      adminNote?: string;
    } = {
      status,
      updatedAt: now,
    };
    if (status === "resolved" || status === "closed") {
      patch.resolvedBy = gate.user.id;
    }
    if (note !== undefined) patch.adminNote = note;
    getDb().update(supportTickets).set(patch).where(eq(supportTickets.id, id)).run();
    writeAdminAudit({
      actorId: gate.user.id,
      actorUsername: gate.user.username,
      action: "support_ticket_status",
      target: id,
      details: status,
    });
  }
  return NextResponse.json({ ok: true, count: ids.length });
}
