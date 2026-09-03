import { NextResponse } from "next/server";
import { softFetchRelatedAnime } from "@/lib/shikimori/client";
import { animeSlug } from "@/lib/shikimori/types";

export const dynamic = "force-dynamic";

/** Clickable franchise season tree from Shikimori. */
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id") || "0");
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: "id_required" }, { status: 400 });
  }
  const nodes = await softFetchRelatedAnime(id);
  return NextResponse.json({
    id,
    nodes: nodes.map((n) => ({
      id: n.id,
      name: n.name || n.russian || String(n.id),
      russian: n.russian || null,
      kind: n.kind || null,
      season: n.season || null,
      poster: n.poster?.mainUrl || n.poster?.originalUrl || null,
      slug: animeSlug(n),
    })),
  });
}
