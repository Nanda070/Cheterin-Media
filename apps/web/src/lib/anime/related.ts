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

const TITLE_STOP = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "to",
  "к",
  "и",
  "на",
  "по",
  "из",
  "tv",
  "тв",
  "ova",
  "ona",
  "movie",
  "film",
  "фильм",
  "special",
  "specials",
  "спецвыпуски",
  "спешл",
  "спешлы",
]);

function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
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

function titleBlob(anime: Pick<ShikimoriAnime, "name" | "russian">) {
  return `${anime.name || ""} ${anime.russian || ""}`.toLowerCase();
}

function kindGroup(
  kind?: string | null,
  anime?: Pick<ShikimoriAnime, "name" | "russian"> | null,
): "tv" | "movie" | "ova" | "other" {
  const title = anime ? titleBlob(anime) : "";
  // Episode-zero / commemorative / specials / spin-off parodies often arrive
  // typed as TV from AniLibria (Konoha Gakuen Den, SD Rock Lee, collabs…).
  if (
    /нулев|episode\s*zero|спецвыпуск|specials?|ova\b|ona\b|памятн|commemorative|recap|итог|gakuen|гакуен|школ[аы]|sunny\s*side|collab|pubg|\bsd\b|rock\s*lee|рок[ае]?\s*ли|пародия|spin[\s-]?off|pv\b|promo/i.test(
      title,
    )
  ) {
    return "ova";
  }
  const k = String(kind || "")
    .trim()
    .toLowerCase();
  if (k === "tv" || k === "ona") return "tv";
  if (k === "movie" || k === "film") return "movie";
  if (
    k === "ova" ||
    k === "special" ||
    k === "music" ||
    k === "pv" ||
    k === "cm"
  ) {
    return "ova";
  }
  return "other";
}

/** Main franchise seasons for the anime-page carousel (not OVAs/films/specials). */
function isFranchiseSeasonCard(
  anime: Pick<ShikimoriAnime, "name" | "russian" | "kind" | "episodes">,
): boolean {
  if (kindGroup(anime.kind, anime) !== "tv") return false;
  // Tiny one-shot "TV" promos / commemoratives slip through kind checks.
  const eps = Number(anime.episodes);
  if (Number.isFinite(eps) && eps > 0 && eps < 3) return false;
  return true;
}

/** Season number from title keys: bare / TV-1 → 1; "2" / TV-2 → 2. */
function seasonNum(key: string): number {
  const m =
    key.match(/(?:^|\s)(?:tv|тв|s|season|сезон)\s*([0-9]{1,2})\b/) ||
    key.match(/\b([0-9]{1,2})(?:st|nd|rd|th)?\s*(?:season|сезон|s)?$/) ||
    key.match(/(?:^|\s)([2-9]|[1-9][0-9])$/);
  if (!m) return 1;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function significantTokens(key: string): string[] {
  return key
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !TITLE_STOP.has(t) && !/^\d{1,2}$/.test(t));
}

function tokensLooseMatch(a: string, b: string): boolean {
  const ta = significantTokens(a);
  const tb = significantTokens(b);
  if (!ta.length || !tb.length) return false;
  let matched = 0;
  for (const x of ta) {
    const hit = tb.some(
      (y) =>
        x === y ||
        (x.length >= 4 &&
          y.length >= 4 &&
          (x.startsWith(y.slice(0, 4)) || y.startsWith(x.slice(0, 4)))),
    );
    if (hit) matched += 1;
  }
  const shorter = Math.min(ta.length, tb.length);
  return matched >= Math.max(2, Math.ceil(shorter * 0.75));
}

function isCatalogId(id: string) {
  return /^(al|av|kd|ah|cl)\d+$/i.test(id);
}

function catalogRank(id: string) {
  const s = String(id || "");
  if (/^al\d+$/i.test(s)) return 0;
  if (/^ah\d+$/i.test(s)) return 1;
  if (/^kd\d+$/i.test(s)) return 2;
  if (/^cl\d+$/i.test(s)) return 3;
  if (isCatalogId(s)) return 4;
  return 5;
}

function sameAnime(
  a: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
  b: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
) {
  if (String(a.id) === String(b.id)) return true;
  const aKeys = titleKeys(a);
  const bKeys = titleKeys(b);
  if (!aKeys.length || !bKeys.length) return false;
  if (aKeys.some((k) => bKeys.includes(k))) return true;

  // Near-duplicates (AL OVA vs Shikimori/Kodik OVA with slightly different RU).
  // Only within the same kind group so TV S2 ≠ S2 special / episode-zero.
  if (kindGroup(a.kind, a) !== kindGroup(b.kind, b)) return false;

  for (const ak of aKeys) {
    for (const bk of bKeys) {
      if (seasonNum(ak) !== seasonNum(bk)) continue;
      if (tokensLooseMatch(ak, bk)) return true;
    }
  }
  return false;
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
  // Prefer AniLibria catalog ids; keep richer poster/score/kind from either side.
  const preferNext = catalogRank(String(next.id)) < catalogRank(String(prev.id));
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
  const wantKind = kindGroup(anime.kind, anime);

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
    if (cardSeason !== wantSeason) rank -= 3;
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
  current: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
): ShikimoriAnime[] {
  const out: ShikimoriAnime[] = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (sameAnime(item, current)) continue;
      const idx = out.findIndex((prev) => sameAnime(prev, item));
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

  // «Франшиза / сезоны»: only sequential TV seasons (Naruto → Shippuuden →
  // Boruto). Drop OVAs, films, specials, and parody spin-offs like Konoha Gakuen.
  return merged.filter(isFranchiseSeasonCard).slice(0, 24);
}
