/**
 * Collapse split seasons / parts into one franchise card for «Просмотрено».
 * Click-through always goes to the first season.
 */

export type FranchiseListItem = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  episodesWatched?: number;
  score?: number | null;
  updatedAt?: number | string | Date;
};

export type GroupedFranchiseItem<T extends FranchiseListItem> = T & {
  memberIds: string[];
  groupedCount: number;
};

const BRACKETS = /\s*[\[【（(][^\]】）)]*[\]】）)]\s*/g;
const TAIL =
  /(?:[:：,.\-–—]\s*)?(?:ova(?:[-\s]*\d+)?|она|ona(?:[-\s]*\d+)?|спешл(?:ы)?|specials?|фильм|movie|часть\s*\d+|part\s*\d+|season\s*\d+|сезон\s*\d+|тв[-\s]*\d+|tv[-\s]*\d+|2nd\s*season|3rd\s*season|\d+(?:st|nd|rd|th)\s*season|[ivxlcdm]{1,6}|\d+)\s*$/i;

export function franchiseDisplayTitle(title: string): string {
  let t = title.replace(BRACKETS, " ").replace(/\s+/g, " ").trim();
  for (let i = 0; i < 10; i++) {
    const next = t.replace(TAIL, "").replace(/[:：,.\-–—]\s*$/u, "").trim();
    if (next === t) break;
    t = next;
  }
  const colon = t.split(/[:：]/);
  if (colon.length > 1) {
    const left = colon[0].trim();
    if (left.length >= 8) t = left.replace(TAIL, "").trim();
  }
  return t.replace(TAIL, "").trim() || title.trim();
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

function wordCount(key: string) {
  return key ? key.split(" ").filter(Boolean).length : 0;
}

/** Merge keys that share a franchise stem (one is a prefix of the other). */
function mergeKey(keys: string[], key: string): string {
  if (key.length < 8) return key;
  const words = wordCount(key);
  for (const other of keys) {
    if (other === key) continue;
    if (other.startsWith(`${key} `) && words >= 2) return other.length < key.length ? other : key;
    if (key.startsWith(`${other} `) && wordCount(other) >= 2 && other.length >= 8) return other;
  }
  return key;
}

function firstSeasonScore(item: FranchiseListItem, rootTitle: string): number {
  const t = item.title.toLowerCase();
  const display = franchiseDisplayTitle(item.title).toLowerCase();
  const root = rootTitle.toLowerCase();
  let score = 0;
  if (display === root) score -= 120;
  if (/тв[-\s]*1\b|tv[-\s]*1\b|часть\s*1\b|part\s*1\b|сезон\s*1\b|season\s*1\b/.test(t)) {
    score -= 80;
  }
  if (/тв[-\s]*[2-9]|tv[-\s]*[2-9]|часть\s*[2-9]|part\s*[2-9]|сезон\s*[2-9]|season\s*[2-9]/.test(t)) {
    score += 50;
  }
  if (/фильм|movie|ova|ona|спешл|special/.test(t)) score += 40;
  score += Math.min(item.title.length, 240);
  score += item.shikimoriId / 1e7;
  return score;
}

function updatedMs(item: FranchiseListItem): number {
  const raw = item.updatedAt;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === "number") return raw;
  if (typeof raw === "string") {
    const n = Date.parse(raw);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/** Group split seasons only when 2+ completed titles share a franchise root. */
export function groupCompletedFranchises<T extends FranchiseListItem>(
  items: T[],
): GroupedFranchiseItem<T>[] {
  const rawKeys = items.map((item) => franchiseKey(item.title));
  const uniqueKeys = [...new Set(rawKeys.filter((k) => k.length >= 8))];

  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = franchiseKey(item.title);
    const bucketKey = key.length >= 8 ? mergeKey(uniqueKeys, key) : `__solo_${item.id}`;
    const list = buckets.get(bucketKey) || [];
    list.push(item);
    buckets.set(bucketKey, list);
  }

  const grouped: GroupedFranchiseItem<T>[] = [];
  for (const list of buckets.values()) {
    if (list.length === 1) {
      const only = list[0];
      grouped.push({
        ...only,
        memberIds: [only.id],
        groupedCount: 1,
      });
      continue;
    }
    const display =
      list
        .map((x) => franchiseDisplayTitle(x.title))
        .sort((a, b) => a.length - b.length)[0] || list[0].title;
    const sorted = [...list].sort(
      (a, b) => firstSeasonScore(a, display) - firstSeasonScore(b, display),
    );
    const first = sorted[0];
    const latest = Math.max(...list.map(updatedMs));
    grouped.push({
      ...first,
      title: display,
      poster: first.poster || list.find((x) => x.poster)?.poster || null,
      score: list.reduce((best, x) => Math.max(best, x.score || 0), 0) || first.score,
      updatedAt: latest ? new Date(latest) : first.updatedAt,
      memberIds: list.map((x) => x.id),
      groupedCount: list.length,
    });
  }

  grouped.sort((a, b) => {
    const byDate = updatedMs(b) - updatedMs(a);
    if (byDate !== 0) return byDate;
    return items.findIndex((x) => x.id === a.id) - items.findIndex((x) => x.id === b.id);
  });
  return grouped;
}
