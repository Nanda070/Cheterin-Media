import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { catalogCardId } from "@/lib/anicli/client";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import { getDb } from "@/lib/db";
import { providerOverrides, titleQuarantine } from "@/lib/db/schema";
import { upsertProviderOverride, getProviderOverride } from "@/lib/matching/overrides";
import { setQuarantineActive } from "@/lib/matching/quarantine";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function providerIdFromCard(
  card: { id?: string | number; primary_provider?: string; providers?: string[] },
  provider: "kodik" | "anilibria",
): string | null {
  const raw = String(card.id ?? "");
  const cid = catalogCardId(card as Parameters<typeof catalogCardId>[0]);
  if (provider === "kodik") {
    if (cid.startsWith("kd")) return cid.slice(2) || raw || null;
    if (card.primary_provider === "kodik") return raw || null;
    return null;
  }
  if (cid.startsWith("al")) return cid.slice(2) || raw || null;
  if (card.primary_provider === "anilibria" || !card.primary_provider) {
    return raw || null;
  }
  return null;
}

export async function GET(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() || "";

  if (q.length >= 2) {
    const cards = await searchCatalogFast(q, 24);
    const results = cards
      .map((card) => {
        const sid = Number(card.shikimori_id);
        if (!Number.isFinite(sid) || sid <= 0) return null;
        return {
          shikimoriId: sid,
          title: card.title || card.title_en || `#${sid}`,
          poster: card.poster || null,
          slug: String(card.slug || catalogCardId(card)),
          kodikId: providerIdFromCard(card, "kodik"),
          anilibriaId: providerIdFromCard(card, "anilibria"),
        };
      })
      .filter(Boolean);
    return NextResponse.json({ results });
  }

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
  const existing = getProviderOverride(sid);
  upsertProviderOverride({
    shikimoriId: sid,
    anilibriaId:
      body.anilibriaId !== undefined
        ? body.anilibriaId
        : existing?.anilibriaId ?? null,
    kodikId:
      body.kodikId !== undefined ? body.kodikId : existing?.kodikId ?? null,
    allohaId:
      body.allohaId !== undefined ? body.allohaId : existing?.allohaId ?? null,
    collapsId:
      body.collapsId !== undefined
        ? body.collapsId
        : existing?.collapsId ?? null,
    notes: body.notes !== undefined ? body.notes : existing?.notes ?? null,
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
