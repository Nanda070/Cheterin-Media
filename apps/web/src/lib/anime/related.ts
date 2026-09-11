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
  canonicalCatalogId,
  filterSuppressedAnime,
  franchisePeerCatalogIds,
  parsePrefixedCatalogId,
} from "@/lib/catalog/aliases";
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

/** Movies / specials / spin-offs that must not appear in «Франшиза / сезоны». */
const FRANCHISE_EXCLUDE_TITLE =
  /нулев|episode\s*zero|спецвыпуск|specials?|ova\b|ona\b|памятн|commemorative|recap|итог|gakuen|гакуен|школ[аы]|sunny\s*side|collab|pubg|\bsd\b|rock\s*lee|рок[ае]?\s*ли|пародия|spin[\s-]?off|pv\b|promo|битва на хидден|hidden.?falls|день,? когда наруто|day (that )?naruto became|the last:?\s*naruto|путь наруто|road to ninja|blood prison|lost tower|найти тёмно|спортивный фестиваль|перекрёсток|яичница|школа конохи|movie|фильм|тиби\s*наруто|chibi/i;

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
  if (FRANCHISE_EXCLUDE_TITLE.test(title)) {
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
  anime: Pick<
    ShikimoriAnime,
    "name" | "russian" | "kind" | "episodes" | "status" | "id"
  >,
): boolean {
  if (kindGroup(anime.kind, anime) !== "tv") return false;
  const status = String(anime.status || "")
    .trim()
    .toLowerCase();
  if (status === "anons" || status === "announced") return false;
  if (FRANCHISE_EXCLUDE_TITLE.test(titleBlob(anime))) return false;

  const eps = Number(anime.episodes);
  // Tiny one-shot "TV" promos / commemoratives (not cour-split seasons ~10–13).
  if (Number.isFinite(eps) && eps > 0 && eps < 8) return false;
  // Franchise graph nodes often lack episode counts — keep seeded catalog ids.
  if (!Number.isFinite(eps) || eps <= 0) {
    return /^(al|av|kd|ah|cl)\d+$/i.test(String(anime.id || ""));
  }
  return true;
}

const ROMAN_SEASON: Record<string, number> = {
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
};

/** Season number from title keys: bare / TV-1 → 1; "2" / TV-2 / II → 2. */
function seasonNum(key: string): number {
  const m =
    key.match(/(?:^|\s)(?:tv|тв|s|season|сезон)\s*[-–]?\s*([0-9]{1,2})\b/) ||
    key.match(/\b([0-9]{1,2})(?:st|nd|rd|th)?\s*(?:season|сезон)\b/);
  if (m) {
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  // "Mushoku Tensei II" / roman season markers (not cour "part 2").
  const roman = key.match(
    /(?:^|\s)(?:tv|тв|s|season|сезон)?\s*(viii|vii|iii|ii|iv|ix|vi|v)\b/,
  );
  if (roman) return ROMAN_SEASON[roman[1]] || 1;
  // Trailing digit only when not a cour/part marker (часть 2 / part 2).
  if (/(?:part|часть|cour|кур)\s*[0-9]{1,2}\b/i.test(key)) return 1;
  const trailing = key.match(/(?:^|\s)([2-9]|[1-9][0-9])$/);
  if (trailing) {
    const n = Number(trailing[1]);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  return 1;
}

/** Cour/part within a season: bare → 1; "Part 2" / «часть 2» → 2. */
function partNum(key: string): number {
  const m = key.match(/(?:^|\s)(?:part|часть|cour|кур)\s*([0-9]{1,2})\b/i);
  if (!m) return 1;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Explicit cour marker if present (null when title has no part/часть). */
function explicitPartNum(keys: string[]): number | null {
  for (const key of keys) {
    const m = key.match(/(?:^|\s)(?:part|часть|cour|кур)\s*([0-9]{1,2})\b/i);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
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

function episodeCount(anime: Pick<ShikimoriAnime, "episodes">): number {
  const n = Number(anime.episodes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function sameAnime(
  a: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
  b: Pick<ShikimoriAnime, "id" | "name" | "russian" | "kind">,
) {
  if (String(a.id) === String(b.id)) return true;
  // Canonical alias (e.g. shiki 1735 ↔ al413).
  const ca = canonicalCatalogId(a.id);
  const cb = canonicalCatalogId(b.id);
  if (ca && (ca === String(b.id).toLowerCase() || ca === cb)) return true;
  if (cb && cb === String(a.id).toLowerCase()) return true;

  const aKeys = titleKeys(a);
  const bKeys = titleKeys(b);
  if (!aKeys.length || !bKeys.length) return false;

  // Cour splits: «часть 2» / Part 2 must not collapse into Part 1 even when
  // an EN title is shared / omits the part marker (common on Kodik).
  const partA = explicitPartNum(aKeys);
  const partB = explicitPartNum(bKeys);
  if (partA != null && partB != null && partA !== partB) return false;
  if (partA != null && partB == null && partA !== 1) return false;
  if (partB != null && partA == null && partB !== 1) return false;

  if (aKeys.some((k) => bKeys.includes(k))) return true;

  // Near-duplicates (AL OVA vs Shikimori/Kodik OVA with slightly different RU).
  // Only within the same kind group so TV S2 ≠ S2 special / episode-zero.
  if (kindGroup(a.kind, a) !== kindGroup(b.kind, b)) return false;

  for (const ak of aKeys) {
    for (const bk of bKeys) {
      if (seasonNum(ak) !== seasonNum(bk)) continue;
      if (partNum(ak) !== partNum(bk)) continue;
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
  // Prefer substantially longer episode lists (500 > 58 / 450).
  const epsPrev = episodeCount(prev);
  const epsNext = episodeCount(next);
  let preferNext =
    catalogRank(String(next.id)) < catalogRank(String(prev.id));
  if (epsNext > epsPrev + 20) preferNext = true;
  else if (epsPrev > epsNext + 20) preferNext = false;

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

  // «Франшиза / сезоны»: only sequential TV seasons (Naruto → Shippuuden →
  // Boruto). Drop OVAs, films, specials, and parody spin-offs like Konoha Gakuen.
  return filterSuppressedAnime(merged.filter(isFranchiseSeasonCard)).slice(0, 24);
}
