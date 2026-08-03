import {
  animeSlug,
  animeTitle,
  searchAnime,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

const MATCH_THRESHOLD = 0.55;

export type AnimeBind = {
  shikimoriId: number;
  animeSlug: string;
  animeTitle: string;
  matchScore: number;
};

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[#@]/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(text: string) {
  return normalize(text)
    .split(" ")
    .filter((t) => t.length >= 2);
}

function scoreOverlap(haystack: string, needle: string): number {
  const h = normalize(haystack);
  const n = normalize(needle);
  if (!h || !n) return 0;
  if (h.includes(n) || n.includes(h)) {
    const shorter = Math.min(h.length, n.length);
    const longer = Math.max(h.length, n.length);
    return Math.min(1, 0.7 + (shorter / longer) * 0.3);
  }
  const ht = new Set(tokens(h));
  const nt = tokens(n);
  if (!nt.length) return 0;
  let hit = 0;
  for (const t of nt) {
    if (ht.has(t)) hit += 1;
  }
  return hit / nt.length;
}

function bestScoreAgainstAnime(corpus: string, anime: ShikimoriAnime): number {
  const names = [anime.russian, anime.name].filter(Boolean) as string[];
  let best = 0;
  for (const name of names) {
    best = Math.max(best, scoreOverlap(corpus, name));
  }
  return best;
}

/** Pull search queries from title/description/tags (hashtags + quoted phrases). */
export function extractSearchQueries(
  title: string,
  description: string | null | undefined,
  tags: string[] = [],
): string[] {
  const out: string[] = [];
  const push = (q: string) => {
    const t = q.trim();
    if (t.length >= 2 && !out.includes(t)) out.push(t);
  };

  push(title.slice(0, 80));

  const blob = `${title}\n${description || ""}`;
  for (const m of blob.matchAll(/#([\p{L}\p{N}_]{2,40})/gu)) {
    push(m[1]!);
  }
  for (const m of blob.matchAll(/[«"']([^«"']{3,60})[»"']/g)) {
    push(m[1]!);
  }
  for (const tag of tags) push(tag);

  return out.slice(0, 6);
}

/**
 * Fuzzy-bind a short's text to a catalog anime via Shikimori search.
 * Returns null when confidence is below threshold (short still publishes).
 */
export async function bindAnimeFromText(input: {
  title: string;
  description?: string | null;
  tags?: string[];
}): Promise<AnimeBind | null> {
  const corpus = [input.title, input.description || "", ...(input.tags || [])].join(" ");
  const queries = extractSearchQueries(input.title, input.description, input.tags);
  if (!queries.length) return null;

  const seen = new Set<string>();
  let best: { anime: ShikimoriAnime; score: number } | null = null;

  for (const q of queries.slice(0, 4)) {
    let results: ShikimoriAnime[] = [];
    try {
      results = await searchAnime(q, 8);
    } catch {
      continue;
    }
    for (const anime of results) {
      if (seen.has(anime.id)) continue;
      seen.add(anime.id);
      const score = bestScoreAgainstAnime(corpus, anime);
      if (!best || score > best.score) best = { anime, score };
    }
  }

  if (!best || best.score < MATCH_THRESHOLD) return null;

  return {
    shikimoriId: Number(best.anime.id),
    animeSlug: animeSlug(best.anime),
    animeTitle: animeTitle(best.anime),
    matchScore: Math.round(best.score * 1000) / 1000,
  };
}
