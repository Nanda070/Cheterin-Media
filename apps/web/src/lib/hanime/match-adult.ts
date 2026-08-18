/**
 * Adult-only title matcher for /hentai and /watch/hentai.
 * Uses the existing unified catalog with genre=Хентай — does not change
 * non-adult catalog, resolve, or /watch/[slug] behavior.
 */
import {
  anicliToAnime,
  fetchUnifiedSearch,
} from "@/lib/anicli/client";
import { ADULT_GENRE_LABEL, isAdultAnime } from "@/lib/anime/adult";
import { animeSlug, animeTitle } from "@/lib/shikimori/types";

const MIN_SCORE = 0.72;

export type AdultPlayableMatch = {
  slug: string;
  name: string;
};

function normalizeTitle(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/\bthe animation\b/g, " ")
    .replace(/\b(ova|ona|special|season|vol|volume|episode|ep)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreMatch(query: string, titles: string[]): number {
  const q = normalizeTitle(query);
  if (!q || q.length < 3) return 0;
  const qTokens = new Set(q.split(" ").filter((t) => t.length > 1));
  let best = 0;
  for (const title of titles) {
    const n = normalizeTitle(title);
    if (!n) continue;
    if (n === q) return 1;
    if (n.includes(q) || q.includes(n)) {
      const ratio =
        Math.min(n.length, q.length) / Math.max(n.length, q.length);
      if (ratio >= 0.5) best = Math.max(best, 0.7 + 0.3 * ratio);
      continue;
    }
    const tokens = n.split(" ").filter((t) => t.length > 1);
    if (!tokens.length || !qTokens.size) continue;
    let hit = 0;
    for (const tok of qTokens) {
      if (tokens.includes(tok)) hit += 1;
    }
    best = Math.max(best, hit / Math.max(qTokens.size, tokens.length));
  }
  return best;
}

/** Find a playable AniLibria/Kodik/Alloha 18+ title by name. Adult genre only. */
export async function findPlayableAdultByTitle(
  title: string,
): Promise<AdultPlayableMatch | null> {
  const q = title.trim();
  if (q.length < 3) return null;
  const cards = await fetchUnifiedSearch(q, 12, { genre: ADULT_GENRE_LABEL });
  let best: (AdultPlayableMatch & { score: number }) | null = null;
  for (const card of cards) {
    const anime = anicliToAnime(card);
    if (!isAdultAnime(anime)) continue;
    const score = scoreMatch(q, [
      card.title || "",
      card.title_en || "",
      anime.name,
      anime.russian || "",
    ]);
    if (score < MIN_SCORE) continue;
    if (!best || score > best.score) {
      best = {
        slug: animeSlug(anime),
        name: animeTitle(anime),
        score,
      };
    }
  }
  return best ? { slug: best.slug, name: best.name } : null;
}
