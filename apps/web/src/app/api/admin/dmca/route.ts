import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dmcaTickets } from "@/lib/db/schema";
import { adminDmcaPatchBodySchema, parseJsonBody } from "@/lib/validation";

async function requireStaff() {
  const user = await getCurrentUser();
  if (!user?.canModerate) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  const rows = getDb()
    .select()
    .from(dmcaTickets)
    .orderBy(desc(dmcaTickets.createdAt))
    .limit(200)
    .all();
  return NextResponse.json({
    tickets: rows.map((t) => ({
      id: t.id,
      email: t.email,
      claimant: t.claimant,
      workTitle: t.workTitle,
      urls: t.urls,
      details: t.details,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
}

export async function PATCH(req: Request) {
  const gate = await requireStaff();
  if ("error" in gate) return gate.error;
  const parsed = await parseJsonBody(req, adminDmcaPatchBodySchema);
  if (!parsed.ok) return parsed.response;
  const { id, status } = parsed.data;
  getDb()
    .update(dmcaTickets)
    .set({
      status,
      updatedAt: new Date(),
      resolvedBy: gate.user.id,
    })
    .where(eq(dmcaTickets.id, id))
    .run();
  writeAdminAudit({
    actorId: gate.user.id,
    actorUsername: gate.user.username,
    action: "dmca_status",
    target: id,
    details: status,
  });
  return NextResponse.json({ ok: true });
}
