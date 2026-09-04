import { NextResponse } from "next/server";
import { anicliToAnime } from "@/lib/anicli/client";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import { type SearchSuggestion } from "@/lib/search/rank";
import { collapseSearchFranchises } from "@/lib/search/franchise-collapse";
import { rememberSearchQuery } from "@/lib/search/server-history";
import { animeSlug } from "@/lib/shikimori/types";

export const dynamic = "force-dynamic";

type CharacterHint = {
  id: number;
  name: string;
  animeTitle?: string | null;
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const studio = (searchParams.get("studio") || "").trim().toLowerCase();
  const limitRaw = Number(searchParams.get("limit") || "8");
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 8, 1), 16);
  const forceMode = searchParams.get("franchise"); // flat | collapse | omit=user pref

  if (q.length < 2) {
    return NextResponse.json({
      results: [] as SearchSuggestion[],
      characterHints: [] as CharacterHint[],
    });
  }

  const user = await getCurrentUser();
  if (user) {
    try {
      rememberSearchQuery(user.id, q);
    } catch {
      /* ignore */
    }
  }

  let cards = await searchCatalogFast(q, Math.max(limit, 24));

  if (studio) {
    cards = cards.filter((c) => {
      const blob = `${c.title || ""} ${c.title_en || ""} ${(c.genres || []).join(" ")}`.toLowerCase();
      return blob.includes(studio);
    });
  }

  const ranked = cards.slice(0, Math.max(limit * 2, 16));

  const flat: SearchSuggestion[] = ranked.map((card) => {
    const anime = anicliToAnime(card);
    return {
      slug: animeSlug(anime),
      title: card.title || card.title_en || "Anime",
      titleEn: card.title_en || null,
      poster: card.poster || null,
    };
  });

  let collapse = Boolean(user?.searchFranchiseCollapse);
  if (forceMode === "flat") collapse = false;
  if (forceMode === "collapse") collapse = true;

  const results = collapseSearchFranchises(flat, collapse).slice(0, limit);

  return NextResponse.json({
    results,
    characterHints: [] as CharacterHint[],
    franchiseCollapse: collapse,
  });
}
