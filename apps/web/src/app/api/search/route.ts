import { NextResponse } from "next/server";
import { anicliToAnime, fetchUnifiedSearch } from "@/lib/anicli/client";
import { filterAdultCards } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { animeSlug } from "@/lib/shikimori/types";
import { sortByTitleMatch, type SearchSuggestion } from "@/lib/search/rank";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const allowAdult = Boolean(user?.canViewAdult);
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const limitRaw = Number(searchParams.get("limit") || "8");
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 8, 1), 16);

  if (q.length < 2) {
    return NextResponse.json({ results: [] as SearchSuggestion[] });
  }

  const cards = filterAdultCards(
    await fetchUnifiedSearch(q, Math.max(limit, 24)),
    allowAdult,
  );
  const ranked = sortByTitleMatch(cards, q, (card) => [card.title, card.title_en]).slice(
    0,
    limit,
  );

  const results: SearchSuggestion[] = ranked.map((card) => {
    const anime = anicliToAnime(card);
    return {
      slug: animeSlug(anime),
      title: card.title || card.title_en || "Anime",
      titleEn: card.title_en || null,
      poster: card.poster || null,
    };
  });

  return NextResponse.json({ results });
}
