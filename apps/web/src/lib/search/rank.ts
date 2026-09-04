export type SearchSuggestion = {
  slug: string;
  title: string;
  titleEn: string | null;
  poster: string | null;
  seasonBadge?: string | null;
  groupedCount?: number;
};

/** Normalize titles for comparison (ru/en, punctuation-insensitive). */
export function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Higher is better: exact → prefix → word-prefix → contains.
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
    else if (key.split(" ").some((w) => w.startsWith(needle))) best = Math.max(best, 60);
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
