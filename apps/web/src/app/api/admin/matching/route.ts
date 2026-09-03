import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { providerOverrides, titleQuarantine } from "@/lib/db/schema";
import { upsertProviderOverride } from "@/lib/matching/overrides";
import { setQuarantineActive } from "@/lib/matching/quarantine";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const db = getDb();
  return NextResponse.json({
    overrides: db.select().from(providerOverrides).all(),
    quarantine: db.select().from(titleQuarantine).all(),
  });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  let body: {
    shikimoriId?: number;
    anilibriaId?: string | null;
    kodikId?: string | null;
    allohaId?: string | null;
    collapsId?: string | null;
    notes?: string | null;
    quarantineActive?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const sid = Number(body.shikimoriId);
  if (!Number.isFinite(sid) || sid <= 0) {
    return NextResponse.json({ error: "shikimori_id_required" }, { status: 400 });
  }
  upsertProviderOverride({
    shikimoriId: sid,
    anilibriaId: body.anilibriaId,
    kodikId: body.kodikId,
    allohaId: body.allohaId,
    collapsId: body.collapsId,
    notes: body.notes,
    updatedBy: gate.user.id,
  });
  if (typeof body.quarantineActive === "boolean") {
    setQuarantineActive(sid, body.quarantineActive);
  }
  writeAdminAudit({
    actorId: gate.user.id,
    actorUsername: gate.user.username,
    action: "provider_override",
    target: String(sid),
  });
  return NextResponse.json({ ok: true });
}
