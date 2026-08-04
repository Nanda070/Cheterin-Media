import {
  anicliToAnime,
  fetchUnifiedSearch,
  relatedFromReleaseCard,
  softFetchAnilibriaFranchise,
  type AnicliReleaseCard,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import {
  softFetchAnimeByTitles,
  softFetchRelatedAnime,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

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

function isCatalogId(id: string) {
  return /^(al|av|kd|ah|cl)\d+$/i.test(id);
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

function pickCatalogMatch(
  results: AnicliReleaseCard[],
  anime: ShikimoriAnime,
): AnicliReleaseCard | null {
  if (!results.length) return null;
  const needles = titleKeys(anime);
  if (!needles.length) return results[0] ?? null;

  const scored = results.map((card) => {
    const keys = [card.title_en, card.title]
      .filter(Boolean)
      .map((v) => normalizeTitleKey(String(v)));
    let rank = 0;
    for (const key of keys) {
      for (const needle of needles) {
        if (key === needle) rank = Math.max(rank, 4);
        else if (key.includes(needle) || needle.includes(key)) rank = Math.max(rank, 2);
      }
    }
    // Prefer AniLibria / primary al cards when titles tie.
    const id = String(card.id);
    if (/^al\d+$/i.test(id) || card.primary_provider === "anilibria") {
      rank += 0.5;
    }
    if (
      card.shikimori_id != null &&
      String(card.shikimori_id) === String(anime.id)
    ) {
      rank = Math.max(rank, 5);
    }
    return { card, rank };
  });

  scored.sort((a, b) => b.rank - a.rank);
  return scored[0]?.rank >= 2 ? scored[0].card : null;
}

/** Remap a Shikimori-related item onto a catalog slug (-al…) when possible. */
async function remapToCatalogSlug(anime: ShikimoriAnime): Promise<ShikimoriAnime> {
  if (isCatalogId(anime.id)) return anime;

  const queries = [anime.name, anime.russian].filter(Boolean) as string[];
  for (const query of queries) {
    try {
      const results = await fetchUnifiedSearch(query, 8);
      const match = pickCatalogMatch(results, anime);
      if (match) return anicliToAnime(match);
    } catch {
      // bridge down — keep Shikimori slug
    }
  }
  return anime;
}

function mergeRelated(
  batches: ShikimoriAnime[][],
  current: Pick<ShikimoriAnime, "id" | "name" | "russian">,
): ShikimoriAnime[] {
  const out: ShikimoriAnime[] = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (sameAnime(item, current)) continue;
      if (out.some((prev) => sameAnime(prev, item))) {
        // Prefer catalog-native ids when merging duplicates.
        const idx = out.findIndex((prev) => sameAnime(prev, item));
        if (idx >= 0 && isCatalogId(item.id) && !isCatalogId(out[idx].id)) {
          out[idx] = { ...out[idx], ...item, id: item.id };
        }
        continue;
      }
      out.push(item);
    }
  }
  return out;
}

export type RelatedLoadInput = {
  source: CatalogSlugSource;
  releaseId: string;
  anime: ShikimoriAnime;
  /** AniLibria release card when already loaded (may carry related/franchise). */
  release?: AnicliReleaseCard | null;
  /** Pre-resolved Shikimori id (from soft title match or slug). */
  shikimoriId?: string | null;
  titles?: (string | null | undefined)[];
};

/**
 * Soft-load franchise / related titles for an anime page.
 * Sources: AniLiberty franchise (when AL), release-embedded related, Shikimori related+franchise.
 * Never throws; returns [] when nothing is available.
 */
export async function loadRelatedAnime(input: RelatedLoadInput): Promise<ShikimoriAnime[]> {
  const { source, releaseId, anime, release } = input;
  const titles =
    input.titles ||
    [anime.name, anime.russian, release?.title_en, release?.title].filter(Boolean);

  const embedded = relatedFromReleaseCard(release).map(anicliToAnime);

  const anilibriaPromise =
    source === "anilibria"
      ? softFetchAnilibriaFranchise(releaseId)
          .then((cards) => cards.map(anicliToAnime))
          .catch(() => [] as ShikimoriAnime[])
      : Promise.resolve([] as ShikimoriAnime[]);

  const shikiIdPromise = (async (): Promise<string | null> => {
    if (input.shikimoriId && /^\d+$/.test(input.shikimoriId)) return input.shikimoriId;
    if (source === "shikimori" && /^\d+$/.test(releaseId)) return releaseId;
    if (release?.shikimori_id != null && String(release.shikimori_id).trim()) {
      const sid = String(release.shikimori_id);
      if (/^\d+$/.test(sid)) return sid;
    }
    // Secondary slugs (-kd/-ah/…) and AniLibria: soft title → Shikimori.
    const match = await softFetchAnimeByTitles(titles);
    return match?.id && /^\d+$/.test(match.id) ? match.id : null;
  })();

  const [alRelated, shikiId] = await Promise.all([anilibriaPromise, shikiIdPromise]);

  const shikiRelated = shikiId
    ? await softFetchRelatedAnime(shikiId).catch(() => [] as ShikimoriAnime[])
    : [];

  // Remap a small batch only — each remap can hit live multi-source search.
  const remappedShiki = (
    await Promise.all(shikiRelated.slice(0, 6).map((item) => remapToCatalogSlug(item)))
  ).filter(Boolean);
  // Keep remaining Shikimori rows without remap (still linkable via -{id} slugs).
  const unmappedTail = shikiRelated.slice(6);

  const merged = mergeRelated(
    [embedded, alRelated, remappedShiki, unmappedTail],
    anime,
  );

  return merged.slice(0, 24);
}
