/**
 * Server-only catalog fetch with local disk snapshot (stale-while-revalidate).
 * Do not import from client components.
 */
import {
  fetchUnifiedCatalog as fetchUnifiedCatalogLive,
  type AnicliReleaseCard,
} from "@/lib/anicli/client";
import { filterSuppressedCatalogCards } from "@/lib/catalog/aliases";
import { tidyCatalogCards } from "@/lib/catalog/dedupe";
import {
  getCachedCatalogPage,
  rememberCatalogSnapshot,
} from "@/lib/catalog/snapshot";
import { bumpSnapshotHit, bumpSnapshotMiss } from "@/lib/watch/resolve-guard";

function withHygiene(results: AnicliReleaseCard[]): AnicliReleaseCard[] {
  return tidyCatalogCards(filterSuppressedCatalogCards(results));
}

/** Min gap between background revalidations (avoids refresh:true storms). */
const BG_THROTTLE_MS = 5 * 60 * 1000;

let _bg: Promise<void> | null = null;
let _lastBgAt = 0;

function refreshInBackground() {
  if (_bg) return;
  const now = Date.now();
  if (now - _lastBgAt < BG_THROTTLE_MS) return;
  _lastBgAt = now;
  _bg = (async () => {
    try {
      // Soft revalidate — do not pass refresh:true (bridge cache / rate limits).
      const { results, meta } = await fetchUnifiedCatalogLive({
        page: 1,
        limit: 48,
      });
      if (results.length) rememberCatalogSnapshot(results, meta);
    } catch {
      /* ignore */
    } finally {
      _bg = null;
    }
  })();
}

export async function fetchUnifiedCatalogCached(opts?: {
  page?: number;
  limit?: number;
  refresh?: boolean;
  q?: string;
  genre?: string | string[];
  sort?: string;
  order?: "asc" | "desc" | string;
}): Promise<{ results: AnicliReleaseCard[]; meta?: Record<string, unknown> }> {
  const page = opts?.page ?? 1;
  const limit = Math.min(Math.max(opts?.limit ?? 36, 1), 48);
  const hasFilters = Boolean(
    opts?.q?.trim() ||
      (Array.isArray(opts?.genre) ? opts.genre.length : opts?.genre?.trim()) ||
      opts?.sort ||
      opts?.order,
  );

  if (!opts?.refresh && !hasFilters && page === 1) {
    const cached = getCachedCatalogPage({ page, limit });
    // Fresh: serve disk snapshot only — no background refresh.
    if (cached && !cached.stale) {
      bumpSnapshotHit();
      return {
        results: withHygiene(cached.results as AnicliReleaseCard[]),
        meta: cached.meta,
      };
    }
    // Stale: serve snapshot + one throttled background refresh (not live in parallel).
    if (cached?.stale) {
      bumpSnapshotHit();
      refreshInBackground();
      return {
        results: withHygiene(cached.results as AnicliReleaseCard[]),
        meta: cached.meta,
      };
    }
  }

  try {
    bumpSnapshotMiss();
    const live = await fetchUnifiedCatalogLive(opts);
    if (!hasFilters && page === 1 && live.results.length && limit >= 36) {
      rememberCatalogSnapshot(live.results, live.meta);
    }
    if (live.results.length) {
      return { results: withHygiene(live.results), meta: live.meta };
    }
    // Snapshot only represents unfiltered page 1 — do not fake pages 2+.
    if (hasFilters || page !== 1) {
      return { results: withHygiene(live.results), meta: live.meta };
    }
  } catch {
    /* fall through to snapshot only for page-1 unfiltered */
    if (hasFilters || page !== 1) return { results: [] };
  }

  // Disk snapshot holds ~first page only; never slice it into fake later pages.
  const cached = getCachedCatalogPage({
    page: 1,
    limit,
    maxAgeMs: 24 * 60 * 60 * 1000,
  });
  if (cached) {
    return {
      results: withHygiene(cached.results as AnicliReleaseCard[]),
      meta: cached.meta,
    };
  }

  return { results: [] };
}
