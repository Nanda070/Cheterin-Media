import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveEpisodeSources } from "@/lib/anicli/client";
import { getProviderOverride } from "@/lib/matching/overrides";
import { toWatchSources } from "@/lib/watch/sources";

import { readCatalogSnapshot } from "@/lib/catalog/snapshot";

export const dynamic = "force-dynamic";

function titleFromSlug(slug: string): { title: string; shikimoriId?: string } | null {
  const snap = readCatalogSnapshot();
  const lower = slug.toLowerCase();
  for (const card of snap?.results || []) {
    const cardSlug = String(card.slug || "").toLowerCase();
    if (cardSlug === lower) {
      const sid = Number((card as { shikimori_id?: number }).shikimori_id || card.id);
      return {
        title: String(card.title || card.title_en || slug),
        shikimoriId: Number.isFinite(sid) && sid > 0 ? String(sid) : undefined,
      };
    }
  }
  return null;
}

/** Admin-only re-resolve with raw JSON for health debugging. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const url = new URL(req.url);
  let title = url.searchParams.get("title")?.trim() || "";
  const slugParam = url.searchParams.get("slug")?.trim() || "";
  const episode = Number(url.searchParams.get("episode") || "1");
  let shikimoriId = url.searchParams.get("shikimori_id");

  if (!title && slugParam) {
    const found = titleFromSlug(slugParam);
    if (found) {
      title = found.title;
      if (!shikimoriId && found.shikimoriId) shikimoriId = found.shikimoriId;
    } else {
      title = slugParam.replace(/-/g, " ");
    }
  }

  if (!title) return NextResponse.json({ error: "title_required" }, { status: 400 });

  const override =
    shikimoriId && Number(shikimoriId) > 0
      ? getProviderOverride(Number(shikimoriId))
      : null;
  const resolved = await resolveEpisodeSources({
    title,
    episode: Number.isFinite(episode) ? episode : 1,
    shikimoriId: shikimoriId || undefined,
    anilibriaId: override?.anilibriaId || url.searchParams.get("anilibria_id"),
  });
  return NextResponse.json({
    found: resolved.found,
    error: resolved.error || null,
    providers: resolved.sources?.map((s) => s.provider) || [],
    episodes_available: resolved.episodes_available || [],
    episodes_total: resolved.episodes_total || 0,
    override,
    sources: toWatchSources(resolved.sources || []),
    raw: resolved,
    query: { title, slug: slugParam || null, episode, shikimoriId: shikimoriId || null },
  });
}
