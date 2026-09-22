export type SearchSuggestion = {
  slug: string;
  title: string;
  titleEn: string | null;
  poster: string | null;
  seasonBadge?: string | null;
  groupedCount?: number;
};

/** Max chars accepted for a user search query (trim then cap). */
export const MAX_SEARCH_QUERY_LENGTH = 120;
/** Min chars after clamp for a usable search. */
export const MIN_SEARCH_QUERY_LENGTH = 2;
/** Defensive cap for normalizeTitleKey inputs (titles + queries). */
const MAX_NORMALIZE_INPUT_LENGTH = 512;

/** Trim + length-cap. Empty/whitespace → `""`. */
export function clampSearchQuery(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH);
}

/** True when the query is long enough to search after clamp. */
export function isUsableSearchQuery(raw: unknown): boolean {
  return clampSearchQuery(raw).length >= MIN_SEARCH_QUERY_LENGTH;
}

/** RU cardinals 0–99 → digit string (longest phrases first when matching tokens). */
const RU_NUMBER_WORDS: Record<string, string> = (() => {
  const ones: Record<string, number> = {
    ноль: 0,
    нуль: 0,
    один: 1,
    одна: 1,
    одно: 1,
    два: 2,
    две: 2,
    три: 3,
    четыре: 4,
    пять: 5,
    шесть: 6,
    семь: 7,
    восемь: 8,
    девять: 9,
  };
  const teens: Record<string, number> = {
    десять: 10,
    одиннадцать: 11,
    двенадцать: 12,
    тринадцать: 13,
    четырнадцать: 14,
    пятнадцать: 15,
    шестнадцать: 16,
    семнадцать: 17,
    восемнадцать: 18,
    девятнадцать: 19,
  };
  const tens: Record<string, number> = {
    двадцать: 20,
    тридцать: 30,
    сорок: 40,
    пятьдесят: 50,
    шестьдесят: 60,
    семьдесят: 70,
    восемьдесят: 80,
    девяносто: 90,
  };

  const map: Record<string, string> = {};
  for (const [w, n] of Object.entries({ ...ones, ...teens, ...tens })) {
    map[w] = String(n);
  }
  // Compounds: «двадцать пять» → 25 (not «двадцать» + «пять»).
  for (const [tensWord, tensVal] of Object.entries(tens)) {
    for (const [onesWord, onesVal] of Object.entries(ones)) {
      if (onesVal === 0) continue;
      map[`${tensWord} ${onesWord}`] = String(tensVal + onesVal);
    }
  }
  return map;
})();

/** Replace RU number-word tokens with digits so «десять» and «10» share a key. */
function canonicalizeRuNumberTokens(tokens: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (i + 1 < tokens.length) {
      const two = `${tokens[i]} ${tokens[i + 1]}`;
      const compound = RU_NUMBER_WORDS[two];
      if (compound !== undefined) {
        out.push(compound);
        i += 2;
        continue;
      }
    }
    const one = RU_NUMBER_WORDS[tokens[i]];
    if (one !== undefined) {
      out.push(one);
      i += 1;
      continue;
    }
    out.push(tokens[i]);
    i += 1;
  }
  return out;
}

/**
 * Light RU case tolerance for longer words (тетрадь/тетради, сезон/сезона).
 * Not full stemming — only prefix / last-char flex for words ≥6 chars.
 */
export function ruWordsSoftMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  const n = Math.min(a.length, b.length);
  if (n < 6) return false;
  const stemLen = n - 1;
  return a.slice(0, stemLen) === b.slice(0, stemLen);
}

function phraseSoftMatch(needle: string, key: string): boolean {
  const nw = needle.split(" ").filter(Boolean);
  const kw = key.split(" ").filter(Boolean);
  if (!nw.length || !kw.length) return false;
  return nw.every((n) => kw.some((k) => ruWordsSoftMatch(n, k)));
}

/**
 * Normalize titles/queries for comparison (ru/en, punctuation-insensitive).
 * Folds ё→е and expands RU number words 0–99 to digits («десять»→«10»).
 */
export function normalizeTitleKey(value: string) {
  const raw = String(value ?? "");
  const capped =
    raw.length > MAX_NORMALIZE_INPUT_LENGTH
      ? raw.slice(0, MAX_NORMALIZE_INPUT_LENGTH)
      : raw;
  const base = capped
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-z0-9а-я]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return "";
  return canonicalizeRuNumberTokens(base.split(" ").filter(Boolean)).join(" ");
}

/**
 * Higher is better: exact → prefix → word-prefix → soft-declension → contains.
 * Returns 0 when there is no useful match.
 */
export function titleMatchRank(
  query: string,
  titles: Array<string | null | undefined>,
): number {
  const needle = normalizeTitleKey(query);
  if (!needle) return 0;

  let best = 0;
  for (const raw of titles) {
    if (!raw) continue;
    const key = normalizeTitleKey(raw);
    if (!key) continue;
    if (key === needle) best = Math.max(best, 100);
    else if (key.startsWith(needle)) best = Math.max(best, 80);
    else if (key.split(" ").some((w) => w.startsWith(needle)))
      best = Math.max(best, 60);
    else if (phraseSoftMatch(needle, key)) best = Math.max(best, 50);
    else if (key.includes(needle)) best = Math.max(best, 40);
  }
  return best;
}

export function sortByTitleMatch<T>(
  items: T[],
  query: string,
  getTitles: (item: T) => Array<string | null | undefined>,
): T[] {
  return [...items]
    .map((item, index) => ({
      item,
      index,
      rank: titleMatchRank(query, getTitles(item)),
    }))
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((row) => row.item);
}
