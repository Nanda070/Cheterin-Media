import { NextResponse } from "next/server";
import { anicliToAnime } from "@/lib/anicli/client";
import { filterAdultCards } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import { type SearchSuggestion } from "@/lib/search/rank";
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

  let cards = filterAdultCards(await searchCatalogFast(q, Math.max(limit, 24)), false);

  if (studio) {
    cards = cards.filter((c) => {
      const blob = `${c.title || ""} ${c.title_en || ""} ${(c.genres || []).join(" ")}`.toLowerCase();
      return blob.includes(studio);
    });
  }

  const ranked = cards.slice(0, limit);

  const results: SearchSuggestion[] = ranked.map((card) => {
    const anime = anicliToAnime(card);
    return {
      slug: animeSlug(anime),
      title: card.title || card.title_en || "Anime",
      titleEn: card.title_en || null,
      poster: card.poster || null,
    };
  });

  return NextResponse.json({ results, characterHints: [] as CharacterHint[] });
}
