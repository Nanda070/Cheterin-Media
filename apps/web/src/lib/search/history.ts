import {
  clampSearchQuery,
  isUsableSearchQuery,
} from "@/lib/search/rank";

const STORAGE_KEY = "chetmedia.search.history";
const MAX_ITEMS = 10;

function canUseStorage() {
  return typeof window !== "undefined";
}

export function getSearchHistory(): string[] {
  if (!canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => clampSearchQuery(x))
      .filter((x) => isUsableSearchQuery(x))
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function pushSearchHistory(query: string) {
  if (!canUseStorage()) return;
  const q = clampSearchQuery(query);
  if (!isUsableSearchQuery(q)) return;
  const next = [q, ...getSearchHistory().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(
    0,
    MAX_ITEMS,
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function removeSearchHistoryItem(query: string) {
  if (!canUseStorage()) return;
  const q = query.trim().toLowerCase();
  const next = getSearchHistory().filter((x) => x.toLowerCase() !== q);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function clearSearchHistory() {
  if (!canUseStorage()) return;
  localStorage.removeItem(STORAGE_KEY);
}
