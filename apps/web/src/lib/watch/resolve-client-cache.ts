/**
 * Client-side sessionStorage cache for /api/watch/resolve results.
 * Keeps results for RESOLVE_CLIENT_TTL_MS so switching between episodes
 * (or switching providers on the same episode) is instant if the data
 * was already prefetched or loaded recently.
 *
 * Intentionally sessionStorage (not localStorage) so the cache is scoped
 * to the browser tab and clears automatically when the tab closes.
 */

const RESOLVE_CLIENT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const STORAGE_PREFIX = "chm_resolve_v1:";
const MAX_ENTRIES = 20; // guard against very long sessions

interface CachedEntry {
  data: unknown;
  expiresAt: number;
}

function cacheKey(params: URLSearchParams): string {
  // Sorted query string so param order doesn't matter.
  const sorted = new URLSearchParams(
    [...params.entries()].sort(([a], [b]) => a.localeCompare(b)),
  );
  return STORAGE_PREFIX + sorted.toString();
}

export function getResolveClientCached(params: URLSearchParams): unknown | null {
  try {
    const key = cacheKey(params);
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CachedEntry;
    if (Date.now() > entry.expiresAt) {
      sessionStorage.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

export function setResolveClientCached(params: URLSearchParams, data: unknown): void {
  try {
    const key = cacheKey(params);
    const entry: CachedEntry = { data, expiresAt: Date.now() + RESOLVE_CLIENT_TTL_MS };
    sessionStorage.setItem(key, JSON.stringify(entry));
    pruneOldEntries();
  } catch {
    // sessionStorage full or unavailable — ignore
  }
}

function pruneOldEntries(): void {
  try {
    const now = Date.now();
    const toDelete: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (!k?.startsWith(STORAGE_PREFIX)) continue;
      try {
        const raw = sessionStorage.getItem(k);
        if (!raw) continue;
        const entry = JSON.parse(raw) as CachedEntry;
        if (now > entry.expiresAt) toDelete.push(k);
      } catch {
        toDelete.push(k!);
      }
    }
    for (const k of toDelete) sessionStorage.removeItem(k);

    // If still over limit, evict oldest.
    const keys: Array<{ key: string; exp: number }> = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (!k?.startsWith(STORAGE_PREFIX)) continue;
      try {
        const raw = sessionStorage.getItem(k);
        if (!raw) continue;
        const entry = JSON.parse(raw) as CachedEntry;
        keys.push({ key: k, exp: entry.expiresAt });
      } catch { /* ignore */ }
    }
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => a.exp - b.exp);
      for (const { key } of keys.slice(0, keys.length - MAX_ENTRIES)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // sessionStorage unavailable
  }
}
