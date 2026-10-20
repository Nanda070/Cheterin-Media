import {
  anicliToAnime,
  fetchAnicliRelease,
  fetchProviderLookup,
  fetchUnifiedSearch,
  relatedFromReleaseCard,
  softFetchAnilibriaFranchise,
  type AnicliReleaseCard,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import {
  explicitPartNum,
  isFranchiseSeasonCard,
  kindGroup,
  normalizeTitleKey,
  partNum,
  sameAnime,
  seasonNum,
  preferFranchisePeer,
  sharesFranchiseIdentity,
  titleKeys,
} from "@/lib/anime/franchise-cour";
import {
  canonicalCatalogId,
  catalogWorkMalId,
  filterSuppressedAnime,
  franchisePeerCatalogIds,
  parsePrefixedCatalogId,
} from "@/lib/catalog/aliases";
import {
  softFetchAnimeByTitles,
  softFetchRelatedAnime,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

function isCatalogId(id: string) {
  return /^(al|av|kd|ah|cl)\d+$/i.test(id);
}

function episodeCount(anime: Pick<ShikimoriAnime, "episodes">): number {
  const n = Number(anime.episodes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function yearOf(anime: Pick<ShikimoriAnime, "season">): number {
  const n = Number(String(anime.season || "").replace(/[^\d]/g, "").slice(0, 4));
  return Number.isFinite(n) && n > 1900 ? n : 0;
}

function relatedSortRank(anime: ShikimoriAnime): number {
  const g = kindGroup(anime.kind, anime);
  if (g === "tv") return 0;
  if (g === "movie") return 1;
  if (g === "ova") return 2;
  return 3;
}

function sortRelated(items: ShikimoriAnime[]): ShikimoriAnime[] {
  return [...items].sort((a, b) => {
    const kr = relatedSortRank(a) - relatedSortRank(b);
    if (kr !== 0) return kr;
    const ya = yearOf(a);
    const yb = yearOf(b);
    if (ya && yb && ya !== yb) return ya - yb;
    const sa = Math.min(...titleKeys(a).map(seasonNum), 1);
    const sb = Math.min(...titleKeys(b).map(seasonNum), 1);
    if (sa !== sb) return sa - sb;
    const pa = Math.min(...titleKeys(a).map(partNum), 1);
    const pb = Math.min(...titleKeys(b).map(partNum), 1);
    if (pa !== pb) return pa - pb;
    return String(a.russian || a.name || "").localeCompare(
      String(b.russian || b.name || ""),
      "ru",
    );
  });
}

function pickPreferred(
  prev: ShikimoriAnime,
  next: ShikimoriAnime,
): ShikimoriAnime {
  const preferNext = preferFranchisePeer(prev, next);
  const epsPrev = episodeCount(prev);
  const epsNext = episodeCount(next);

  const base = preferNext ? next : prev;
  const donor = preferNext ? prev : next;
  return {
    ...donor,
    ...base,
    id: base.id,
    poster: base.poster || donor.poster,
    score: base.score ?? donor.score,
    kind: base.kind || donor.kind,
    season: base.season || donor.season,
    episodes: Math.max(epsPrev, epsNext) || base.episodes || donor.episodes,
    providers: Array.from(
      new Set([...(base.providers || []), ...(donor.providers || [])]),
    ),
  };
}

function pickCatalogMatch(
  results: AnicliReleaseCard[],
  anime: ShikimoriAnime,
): AnicliReleaseCard | null {
  if (!results.length) return null;
  const needles = titleKeys(anime);
  if (!needles.length) return results[0] ?? null;
  const wantSeason = Math.min(...needles.map(seasonNum), 1);
  const wantPart = explicitPartNum(needles);
  const wantKind = kindGroup(anime.kind, anime);
  const wantCanonical = canonicalCatalogId(anime.id);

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
    const cardSeason = Math.min(...keys.map(seasonNum), 1);
    // S2+ must not remap onto a bare S1 catalog row (Edgerunners 2 ↛ al9307).
    if (wantSeason >= 2 && cardSeason !== wantSeason) {
      return { card, rank: -99 };
    }
    // Inverse: S1 must not latch onto an explicit S2+ catalog/provider row.
    if (wantSeason <= 1 && cardSeason >= 2) {
      return { card, rank: -99 };
    }
    if (cardSeason !== wantSeason) rank -= 3;
    // Do not remap Part 2 onto Part 1 (or vice versa) when searching catalog.
    const cardPart = explicitPartNum(keys);
    if (wantPart != null && cardPart != null && wantPart !== cardPart) rank -= 4;
    else if (wantPart != null && cardPart == null && wantPart !== 1) rank -= 3;
    else if (cardPart != null && wantPart == null && cardPart !== 1) rank -= 3;
    else if (wantPart != null && cardPart != null && wantPart === cardPart) rank += 1;
    const type = String(card.type || "")
      .trim()
      .toLowerCase();
    const cardKind = kindGroup(
      type === "film" ? "movie" : type === "tv" || !type ? "tv" : type,
      { name: card.title_en || card.title || "", russian: card.title || null },
    );
    if (wantKind !== "other" && cardKind !== wantKind) rank -= 2;
    // Prefer AniLibria / primary al cards when titles tie.
    const id = String(card.id);
    if (/^al\d+$/i.test(id) || card.primary_provider === "anilibria") {
      rank += 0.5;
    }
    if (wantCanonical && id.toLowerCase() === wantCanonical.toLowerCase()) {
      rank = Math.max(rank, 6);
    }
    if (
      card.shikimori_id != null &&
      String(card.shikimori_id) === String(anime.id)
    ) {
      rank = Math.max(rank, 5);
    }
    const eps = Number(card.episodes_total);
    if (Number.isFinite(eps) && eps >= 100) rank += 0.25;
    return { card, rank };
  });

  scored.sort((a, b) => b.rank - a.rank);
  return scored[0]?.rank >= 2 ? scored[0].card : null;
}

async function resolveCatalogCardByPrefixedId(
  catalogId: string,
): Promise<AnicliReleaseCard | null> {
  const parsed = parsePrefixedCatalogId(catalogId);
  if (!parsed) return null;
  try {
    if (parsed.source === "anilibria") {
      const detail = await fetchAnicliRelease(parsed.id);
      return detail?.release ?? null;
    }
    return await fetchProviderLookup(parsed.source, parsed.id);
  } catch {
    return null;
  }
}

/** Remap a Shikimori-related item onto a catalog slug (-al…) when possible. */
async function remapToCatalogSlug(anime: ShikimoriAnime): Promise<ShikimoriAnime> {
  if (isCatalogId(anime.id)) return anime;

  // Explicit alias map (Shippuuden 1735 → al413) before fuzzy search.
  const canonical = canonicalCatalogId(anime.id);
  if (canonical) {
    const card = await resolveCatalogCardByPrefixedId(canonical);
    if (card) return anicliToAnime(card);
  }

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

/** Inject known mainline peers so franchise rails stay bidirectional. */
async function loadFranchiseSeedPeers(
  catalogId: string | null | undefined,
  shikiId: string | null | undefined,
): Promise<ShikimoriAnime[]> {
  const peers = franchisePeerCatalogIds(catalogId, shikiId);
  if (!peers.length) return [];
  const cards = await Promise.all(
    peers.map((id) => resolveCatalogCardByPrefixedId(id)),
  );
  return cards.filter(Boolean).map((c) => anicliToAnime(c!));
}

function mergeRelated(
  batches: ShikimoriAnime[][],
  current: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
): ShikimoriAnime[] {
  const out: ShikimoriAnime[] = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (sameAnime(item, current)) continue;
      const idx = out.findIndex((prev) => {
        if (sameAnime(prev, item)) return true;
        const malA = catalogWorkMalId(prev);
        const malB = catalogWorkMalId(item);
        return Boolean(malA && malB && malA === malB);
      });
      if (idx >= 0) {
        out[idx] = pickPreferred(out[idx], item);
        continue;
      }
      out.push(item);
    }
  }
  return sortRelated(out);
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
 * Sources: AniLiberty franchise (when AL), release-embedded related, Shikimori related+franchise,
 * plus mainline franchise seeds (Naruto ↔ Shippuuden ↔ Boruto; Mushoku cours).
 * Never throws; returns [] when nothing is available.
 */
export async function loadRelatedAnime(input: RelatedLoadInput): Promise<ShikimoriAnime[]> {
  const { source, releaseId, anime, release } = input;
  const titles =
    input.titles ||
    [anime.name, anime.russian, release?.title_en, release?.title].filter(Boolean);

  const catalogId = isCatalogId(String(anime.id))
    ? String(anime.id)
    : source !== "shikimori"
      ? `${source === "anilibria" ? "al" : source === "kodik" ? "kd" : source === "alloha" ? "ah" : source === "collaps" ? "cl" : "av"}${releaseId}`
      : null;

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

  // Remap franchise rows so Shippuuden 1735 / Boruto 34566 become catalog ids.
  // Cap remaps to keep SSR bounded; seeds cover the mainline peers.
  const remappedShiki = (
    await Promise.all(shikiRelated.slice(0, 12).map((item) => remapToCatalogSlug(item)))
  ).filter(Boolean);
  const unmappedTail = shikiRelated.slice(12);

  const seedPeers = await loadFranchiseSeedPeers(
    catalogId || String(anime.id),
    shikiId,
  );

  const merged = mergeRelated(
    [seedPeers, embedded, alRelated, remappedShiki, unmappedTail],
    anime,
  );

  const seedIds = new Set(
    seedPeers.map((p) => String(p.id).toLowerCase()).filter(Boolean),
  );

  // «Франшиза / сезоны»: only sequential TV seasons (Naruto → Shippuuden →
  // Boruto). Drop OVAs, films, specials, parody spin-offs, and crossover
  // peers (One Piece ↛ Toriko / DBZ) that slip past relation filters.
  return filterSuppressedAnime(
    merged.filter((item) => {
      if (!isFranchiseSeasonCard(item)) return false;
      if (seedIds.has(String(item.id).toLowerCase())) return true;
      return sharesFranchiseIdentity(anime, item);
    }),
  ).slice(0, 24);
}
