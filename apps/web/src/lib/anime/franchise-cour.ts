/**
 * Franchise rail cour/part matching — shared by related.ts rails.
 *
 * Invariants (all titles, not per-franchise):
 * 1. Cour/part splits of main TV seasons stay in the rail (RU/EN part/часть/cour).
 * 2. Short legitimate TV cours (~10–13 eps) are kept; only tiny promos (<8 eps) drop.
 * 3. sameAnime must not collapse distinct parts/cours into one entry.
 * 4. Movies / OVAs / specials / spin-offs still filtered via kind + exclude regex.
 * Seeds (Naruto/Mushoku) are safety nets only — filter/dedupe must be globally correct.
 */

import {
  canonicalCatalogId,
  catalogProviderRank,
} from "../catalog/aliases";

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
  // Cour markers are structural, not franchise identity tokens.
  "part",
  "часть",
  "cour",
  "кур",
]);

/** Movies / specials / spin-offs that must not appear in «Франшиза / сезоны». */
export const FRANCHISE_EXCLUDE_TITLE =
  /нулев|episode\s*zero|спецвыпуск|specials?|ova\b|ona\b|памятн|commemorative|recap|итог|gakuen|гакуен|школ[аы]|sunny\s*side|collab|pubg|\bsd\b|rock\s*lee|рок[ае]?\s*ли|пародия|spin[\s-]?off|pv\b|promo|битва на хидден|hidden.?falls|день,? когда наруто|day (that )?naruto became|the last:?\s*naruto|путь наруто|road to ninja|blood prison|lost tower|найти тёмно|спортивный фестиваль|перекрёсток|яичница|школа конохи|movie|фильм|тиби\s*наруто|chibi|dream\s*9|super\s*collaboration/i;

const ROMAN_NUM: Record<string, number> = {
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
};

export type CourTitle = {
  id?: string | number | null;
  name?: string | null;
  russian?: string | null;
  kind?: string | null;
  episodes?: number | null;
  status?: string | null;
};

/** Parse "2" / "II" / "ii" → positive int, else 0. */
function parsePartToken(raw: string): number {
  const t = String(raw || "")
    .trim()
    .toLowerCase();
  if (!t) return 0;
  if (/^\d{1,2}$/.test(t)) {
    const n = Number(t);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return ROMAN_NUM[t] || 0;
}

/**
 * Cour/part within a title key: Part 2 / «часть 2» / 2nd cour / Part II.
 * Returns null when no explicit cour marker.
 */
export function matchCourPart(key: string): number | null {
  const labeled = key.match(
    /(?:^|\s)(?:part|часть|cour|кур)\s*([0-9]{1,2}|viii|vii|iii|ii|iv|ix|vi|v)\b/i,
  );
  if (labeled) {
    const n = parsePartToken(labeled[1]);
    return n > 0 ? n : null;
  }
  const ordinal = key.match(
    /(?:^|\s)([0-9]{1,2})(?:st|nd|rd|th)\s*(?:part|часть|cour|кур)\b/i,
  );
  if (ordinal) {
    const n = Number(ordinal[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function hasCourPartMarker(key: string): boolean {
  return matchCourPart(key) != null;
}

export function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function titleKeys(anime: Pick<CourTitle, "name" | "russian">) {
  return [anime.name, anime.russian]
    .filter(Boolean)
    .map((v) => normalizeTitleKey(String(v)))
    .filter(Boolean);
}

export function titleBlob(anime: Pick<CourTitle, "name" | "russian">) {
  return `${anime.name || ""} ${anime.russian || ""}`.toLowerCase();
}

export function kindGroup(
  kind?: string | null,
  anime?: Pick<CourTitle, "name" | "russian"> | null,
): "tv" | "movie" | "ova" | "other" {
  const title = anime ? titleBlob(anime) : "";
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
export function isFranchiseSeasonCard(anime: CourTitle): boolean {
  if (kindGroup(anime.kind, anime) !== "tv") return false;
  const status = String(anime.status || "")
    .trim()
    .toLowerCase();
  if (status === "anons" || status === "announced") return false;
  if (FRANCHISE_EXCLUDE_TITLE.test(titleBlob(anime))) return false;

  const eps = Number(anime.episodes);
  // Tiny one-shot "TV" promos / commemoratives (not cour-split seasons ~10–13).
  if (Number.isFinite(eps) && eps > 0 && eps < 8) return false;
  if (!Number.isFinite(eps) || eps <= 0) {
    return /^(al|av|kd|ah|cl)\d+$/i.test(String(anime.id || ""));
  }
  return true;
}

/**
 * Same franchise identity by title tokens (One Piece ↔ Gyojin Tou-hen),
 * not crossover peers (One Piece ↛ Toriko / Dragon Ball Z).
 */
export function sharesFranchiseIdentity(
  current: Pick<CourTitle, "name" | "russian">,
  other: Pick<CourTitle, "name" | "russian">,
): boolean {
  const aKeys = titleKeys(current);
  const bKeys = titleKeys(other);
  if (!aKeys.length || !bKeys.length) return false;

  for (const ak of aKeys) {
    for (const bk of bKeys) {
      if (ak === bk) return true;
      if (ak.length >= 6 && bk.length >= 6 && (ak.includes(bk) || bk.includes(ak))) {
        return true;
      }
      if (tokensLooseMatch(ak, bk)) return true;
    }
  }
  return false;
}

/** Season number from title keys: bare / TV-1 → 1; "2" / TV-2 / II → 2. */
export function seasonNum(key: string): number {
  const m =
    key.match(/(?:^|\s)(?:tv|тв|s|season|сезон)\s*[-–]?\s*([0-9]{1,2})\b/) ||
    key.match(/\b([0-9]{1,2})(?:st|nd|rd|th)?\s*(?:season|сезон)\b/);
  if (m) {
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  // Cour markers are never season numbers ("Part II" ≠ season 2).
  if (hasCourPartMarker(key)) return 1;
  const roman = key.match(
    /(?:^|\s)(?:tv|тв|s|season|сезон)?\s*(viii|vii|iii|ii|iv|ix|vi|v)\b/,
  );
  if (roman) return ROMAN_NUM[roman[1].toLowerCase()] || 1;
  const trailing = key.match(/(?:^|\s)([2-9]|[1-9][0-9])$/);
  if (trailing) {
    const n = Number(trailing[1]);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }
  return 1;
}

/** Cour/part within a season: bare → 1; "Part 2" / «часть 2» / 2nd cour → 2. */
export function partNum(key: string): number {
  return matchCourPart(key) ?? 1;
}

/** Explicit cour marker if present (null when title has no part/часть). */
export function explicitPartNum(keys: string[]): number | null {
  for (const key of keys) {
    const n = matchCourPart(key);
    if (n != null) return n;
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

/**
 * When two catalog rows are the same Shikimori work, pick the better slug.
 * Episode totals must not demote AniLibria (short pack) below Alloha/Kodik stubs.
 */
export function preferFranchisePeer(
  prev: Pick<CourTitle, "id" | "episodes">,
  next: Pick<CourTitle, "id" | "episodes">,
): boolean {
  const rankPrev = catalogProviderRank(String(prev.id || ""));
  const rankNext = catalogProviderRank(String(next.id || ""));
  const epsPrev = Number(prev.episodes);
  const epsNext = Number(next.episodes);
  const ePrev = Number.isFinite(epsPrev) && epsPrev > 0 ? epsPrev : 0;
  const eNext = Number.isFinite(epsNext) && epsNext > 0 ? epsNext : 0;

  if (rankPrev !== rankNext) {
    return rankNext < rankPrev;
  }
  if (eNext > ePrev + 20) return true;
  if (ePrev > eNext + 20) return false;
  return rankNext < rankPrev;
}

export function sameAnime(
  a: Pick<CourTitle, "id" | "name" | "russian" | "kind">,
  b: Pick<CourTitle, "id" | "name" | "russian" | "kind">,
) {
  if (String(a.id) === String(b.id)) return true;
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
