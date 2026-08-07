import { NextResponse } from "next/server";
import { anicliToAnime, fetchUnifiedSearch } from "@/lib/anicli/client";
import { filterAdultCards } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { sortByFuzzyTitleMatch } from "@/lib/search/fuzzy";
import { type SearchSuggestion } from "@/lib/search/rank";
import { rememberSearchQuery } from "@/lib/search/server-history";
import { animeSlug } from "@/lib/shikimori/types";

export const dynamic = "force-dynamic";

type CharacterHint = {
  id: number;
  name: string;
  animeTitle?: string | null;
};

async function fetchCharacterHints(q: string, limit = 3): Promise<CharacterHint[]> {
  try {
    const ua =
      process.env.SHIKIMORI_USER_AGENT ||
      "ChetMedia/0.1 (local; https://chetmedia.com; contact@chetmedia.com)";
    const res = await fetch(
      `https://shikimori.one/api/characters/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      {
        headers: { "User-Agent": ua, Accept: "application/json" },
        signal: AbortSignal.timeout(2500),
        next: { revalidate: 3600 },
      },
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id: number;
      name?: string;
      russian?: string | null;
      animes?: Array<{ name?: string; russian?: string | null }> | null;
    }>;
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, limit).map((c) => ({
      id: c.id,
      name: c.russian || c.name || `Character ${c.id}`,
      animeTitle: c.animes?.[0]?.russian || c.animes?.[0]?.name || null,
    }));
  } catch {
    return [];
  }
}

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

  let cards = filterAdultCards(
    await fetchUnifiedSearch(q, Math.max(limit, 24)),
    false,
  );

  if (studio) {
    cards = cards.filter((c) => {
      const blob = `${c.title || ""} ${c.title_en || ""} ${(c.genres || []).join(" ")}`.toLowerCase();
      return blob.includes(studio);
    });
  }

  const ranked = sortByFuzzyTitleMatch(cards, q, (card) => [
    card.title,
    card.title_en,
  ]).slice(0, limit);

  const results: SearchSuggestion[] = ranked.map((card) => {
    const anime = anicliToAnime(card);
    return {
      slug: animeSlug(anime),
      title: card.title || card.title_en || "Anime",
      titleEn: card.title_en || null,
      poster: card.poster || null,
    };
  });

  const characterHints =
    ranked.length < 3 ? await fetchCharacterHints(q, 3) : ([] as CharacterHint[]);

  return NextResponse.json({ results, characterHints });
}
