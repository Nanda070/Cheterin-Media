import { franchiseDisplayTitle } from "@/lib/lists/franchise-group";

export type FranchiseSearchItem = {
  slug: string;
  title: string;
  titleEn?: string | null;
  poster?: string | null;
  /** Season badge e.g. S1–S3 when collapsed. */
  seasonBadge?: string | null;
  groupedCount?: number;
};

const SEASON_NUM =
  /(?:сезон|season|тв|tv|часть|part)\s*([0-9]{1,2})|([0-9]{1,2})(?:st|nd|rd|th)\s*season|s([0-9]{1,2})\b/i;

function seasonNumber(title: string): number | null {
  const m = SEASON_NUM.exec(title);
  if (!m) return null;
  const n = Number(m[1] || m[2] || m[3]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function franchiseKey(title: string): string {
  return franchiseDisplayTitle(title)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[-‐‑–—]/g, " ")
    .replace(/[^a-z0-9а-я]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatBadge(seasons: number[]): string | null {
  const uniq = [...new Set(seasons.filter((n) => n > 0))].sort((a, b) => a - b);
  if (uniq.length < 2) {
    if (uniq.length === 1 && seasons.length >= 2) return `S1–S${uniq[0]}`;
    return seasons.length >= 2 ? `×${seasons.length}` : null;
  }
  return `S${uniq[0]}–S${uniq[uniq.length - 1]}`;
}

/**
 * Collapse search/top results into franchise cards when enabled.
 * Flat mode returns items unchanged (no badge).
 * Never returns an empty array when `items` is non-empty.
 */
export function collapseSearchFranchises<T extends FranchiseSearchItem>(
  items: T[],
  enabled: boolean,
): (T & { seasonBadge?: string | null; groupedCount?: number })[] {
  if (!items.length) return [];
  if (!enabled || items.length < 2) {
    return items.map((x) => ({ ...x, seasonBadge: null, groupedCount: 1 }));
  }

  try {
    const buckets = new Map<string, T[]>();
    for (const item of items) {
      const key = franchiseKey(item.title || item.titleEn || item.slug);
      const bucketKey = key.length >= 6 ? key : `__solo_${item.slug}`;
      const list = buckets.get(bucketKey) || [];
      list.push(item);
      buckets.set(bucketKey, list);
    }

    const out: (T & { seasonBadge?: string | null; groupedCount?: number })[] = [];
    for (const list of buckets.values()) {
      if (list.length === 1) {
        out.push({ ...list[0], seasonBadge: null, groupedCount: 1 });
        continue;
      }
      const seasons = list.map((x) => seasonNumber(x.title) || 0);
      const display =
        list
          .map((x) => franchiseDisplayTitle(x.title))
          .sort((a, b) => a.length - b.length)[0] || list[0].title;
      const first = [...list].sort((a, b) => {
        const sa = seasonNumber(a.title) ?? 99;
        const sb = seasonNumber(b.title) ?? 99;
        return sa - sb;
      })[0];
      out.push({
        ...first,
        title: display,
        seasonBadge: formatBadge(seasons.length ? seasons : list.map((_, i) => i + 1)),
        groupedCount: list.length,
      });
    }

    // Preserve original relative order by first member appearance.
    const order = new Map(items.map((x, i) => [x.slug, i]));
    out.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
    return out.length ? out : items.map((x) => ({ ...x, seasonBadge: null, groupedCount: 1 }));
  } catch {
    return items.map((x) => ({ ...x, seasonBadge: null, groupedCount: 1 }));
  }
}
