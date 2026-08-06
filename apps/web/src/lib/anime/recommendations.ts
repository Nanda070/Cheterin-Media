import { anicliToAnime } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";
import {
  filterAdultAnime,
  filterAdultGenreMeta,
  isAdultAnime,
  isAdultGenreName,
} from "@/lib/anime/adult";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleKeys(anime: Pick<ShikimoriAnime, "name" | "russian">) {
  return [anime.name, anime.russian]
    .filter(Boolean)
    .map((v) => normalizeTitleKey(String(v)))
    .filter(Boolean);
}

function sameAnime(
  a: Pick<ShikimoriAnime, "id" | "name" | "russian">,
  b: Pick<ShikimoriAnime, "id" | "name" | "russian">,
) {
  if (String(a.id) === String(b.id)) return true;
  const aKeys = titleKeys(a);
  const bKeys = new Set(titleKeys(b));
  return aKeys.length > 0 && aKeys.some((k) => bKeys.has(k));
}

function genreLabels(anime: Pick<ShikimoriAnime, "genres">): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const g of anime.genres || []) {
    const name = String(g.russian || g.name || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function genreKeySet(anime: Pick<ShikimoriAnime, "genres">): Set<string> {
  return new Set(genreLabels(anime).map((g) => g.toLowerCase()));
}

function overlapScore(have: Set<string>, candidate: ShikimoriAnime): number {
  const theirs = genreKeySet(candidate);
  let n = 0;
  for (const g of have) {
    if (theirs.has(g)) n += 1;
  }
  return n;
}

/**
 * Similar titles by shared genres from the unified catalog.
 * Soft: never throws; returns [] when genres/catalog unavailable.
 */
export async function loadSimilarByGenres(opts: {
  anime: ShikimoriAnime;
  /** Already shown (franchise / related) — excluded from results. */
  exclude?: ShikimoriAnime[];
  limit?: number;
  allowAdult?: boolean;
}): Promise<ShikimoriAnime[]> {
  const limit = Math.min(Math.max(opts.limit ?? 18, 1), 24);
  const allowAdult = opts.allowAdult ?? true;
  const genres = genreLabels(opts.anime).filter(
    (g) => allowAdult || !isAdultGenreName(g),
  );
  if (!genres.length) return [];

  const have = genreKeySet(opts.anime);
  // Top genres first — bridge ORs selected genres.
  const queryGenres = genres.slice(0, 3);

  try {
    const { results } = await fetchUnifiedCatalog({
      page: 1,
      limit: 48,
      genre: queryGenres.join(","),
      sort: "popular",
      order: "desc",
    });
    const candidates = filterAdultAnime(results.map(anicliToAnime), allowAdult);
    const exclude = [opts.anime, ...(opts.exclude || [])];

    const scored = candidates
      .filter((item) => !exclude.some((ex) => sameAnime(ex, item)))
      .map((item) => {
        const overlap = overlapScore(have, item);
        const score =
          item.score != null && Number.isFinite(Number(item.score))
            ? Number(item.score)
            : 0;
        return { item, overlap, score };
      })
      .filter((row) => row.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap || b.score - a.score);

    return scored.slice(0, limit).map((r) => r.item);
  } catch {
    return [];
  }
}

/**
 * «Похожие»: franchise/related first, then genre-overlap fillers.
 */
export async function loadSimilarAnime(opts: {
  anime: ShikimoriAnime;
  related?: ShikimoriAnime[];
  limit?: number;
  allowAdult?: boolean;
}): Promise<ShikimoriAnime[]> {
  const limit = Math.min(Math.max(opts.limit ?? 18, 1), 24);
  const allowAdult = opts.allowAdult ?? true;
  const related = filterAdultAnime(opts.related || [], allowAdult);
  const byGenre = await loadSimilarByGenres({
    anime: opts.anime,
    exclude: related,
    limit,
    allowAdult,
  });

  const out: ShikimoriAnime[] = [];
  for (const item of [...related, ...byGenre]) {
    if (sameAnime(item, opts.anime)) continue;
    if (out.some((prev) => sameAnime(prev, item))) continue;
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Home «Рекомендуем»: popular unified-catalog slice (soft fallback []).
 */
export async function loadHomeRecommendations(
  limit = 18,
  opts?: { allowAdult?: boolean },
): Promise<ShikimoriAnime[]> {
  const cap = Math.min(Math.max(limit, 1), 24);
  const allowAdult = opts?.allowAdult ?? true;
  try {
    // Unfiltered page-1 hits the disk snapshot SWR path when available.
    // Rank locally by popularity/score so we keep snapshot SWR (no sort filter).
    const { results, meta } = await fetchUnifiedCatalog({
      page: 1,
      limit: Math.min(cap + 6, 48),
    });

    const num = (v: unknown) =>
      v != null && Number.isFinite(Number(v)) ? Number(v) : 0;
    const ranked = [...results].sort((a, b) => {
      const byPop = num(b.popularity) - num(a.popularity);
      if (byPop !== 0) return byPop;
      return num(b.score ?? b.rating) - num(a.score ?? a.rating);
    });

    let items = filterAdultAnime(ranked.map(anicliToAnime), allowAdult);
    if (items.length >= Math.min(8, cap)) {
      return items.slice(0, cap);
    }

    // If popular sort is thin, try top genres from meta for a denser mix.
    const genres = filterAdultGenreMeta(
      (meta as { genres?: { name: string; count: number }[] } | undefined)?.genres ||
        [],
    );
    if (genres.length) {
      const top = genres.slice(0, 2).map((g) => g.name);
      const { results: byGenre } = await fetchUnifiedCatalog({
        page: 1,
        limit: cap,
        genre: top.join(","),
        sort: "rating",
        order: "desc",
      });
      const seen = new Set(items.map((i) => String(i.id)));
      for (const card of byGenre) {
        const anime = anicliToAnime(card);
        if (!allowAdult && isAdultAnime(anime)) continue;
        if (seen.has(String(anime.id))) continue;
        seen.add(String(anime.id));
        items.push(anime);
        if (items.length >= cap) break;
      }
    }
    return items.slice(0, cap);
  } catch {
    return [];
  }
}
