import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { ratings } from "@/lib/db/schema";

function resolveShikimoriId(slugOrId: string): number | null {
  const asNum = Number(slugOrId);
  if (Number.isFinite(asNum) && asNum > 0) return Math.floor(asNum);
  const snap = readCatalogSnapshot();
  const needle = slugOrId.trim().toLowerCase();
  for (const card of snap?.results || []) {
    if (String(card.slug || "").toLowerCase() === needle) {
      const sid = Number((card as { shikimori_id?: number }).shikimori_id || card.id);
      if (Number.isFinite(sid) && sid > 0) return sid;
    }
  }
  return null;
}

/** CSV: shikimori_id,score OR slug,score (header optional). Score 1–10. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: { csv?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const csv = String(body.csv || "");
  if (!csv.trim() || csv.length > 2_000_000) {
    return NextResponse.json({ error: "bad_csv" }, { status: 400 });
  }

  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let imported = 0;
  const db = getDb();
  const now = new Date();

  for (const line of lines) {
    if (/^(shikimori_id|slug|id)\b/i.test(line)) continue;
    const parts = line.split(/[,;\t]/).map((p) => p.trim().replace(/^"|"$/g, ""));
    if (parts.length < 2) continue;
    const sid = resolveShikimoriId(parts[0]);
    const score = Number(parts[1]);
    if (!sid || !Number.isFinite(score) || score < 1 || score > 10) continue;
    const s = Math.round(score);

    const existing = db
      .select()
      .from(ratings)
      .where(and(eq(ratings.userId, user.id), eq(ratings.shikimoriId, sid)))
      .get();
    if (existing) {
      db.update(ratings)
        .set({ score: s, updatedAt: now })
        .where(eq(ratings.id, existing.id))
        .run();
    } else {
      db.insert(ratings)
        .values({
          id: crypto.randomUUID(),
          userId: user.id,
          shikimoriId: sid,
          score: s,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
    imported += 1;
  }

  return NextResponse.json({ ok: true, imported });
}
