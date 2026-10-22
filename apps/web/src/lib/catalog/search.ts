import {
  fetchUnifiedCatalog,
  type AnicliReleaseCard,
} from "@/lib/anicli/client";
import { filterSuppressedCatalogCards } from "@/lib/catalog/aliases";
import { tidyCatalogCards } from "@/lib/catalog/dedupe";
import { getCatalogIndex, type CatalogSnapshotCard } from "@/lib/catalog/snapshot";
import { expandSearchQueries, sortByFuzzyTitleMatch } from "@/lib/search/fuzzy";
import { clampSearchQuery, isUsableSearchQuery } from "@/lib/search/rank";

/** Need a real dump (not a single browse page) before trusting local search alone. */
const MIN_LOCAL_TITLES = 200;

function rankCards<T extends { title?: string; title_en?: string; id?: string | number }>(
  items: T[],
  query: string,
  limit: number,
): T[] {
  return sortByFuzzyTitleMatch(items, query, (card) => [
    card.title,
    card.title_en,
  ]).slice(0, limit);
}

function cardKey(card: { id?: string | number; slug?: string; title?: string; title_en?: string }) {
  if (card.id != null && String(card.id)) return `id:${card.id}`;
  if (card.slug) return `slug:${card.slug}`;
  return `t:${card.title_en || card.title || ""}`;
}

/** Sync search against the on-disk snapshot (in-memory after first read). */
export function searchCatalogSnapshot(
  query: string,
  limit: number,
): CatalogSnapshotCard[] {
  const q = clampSearchQuery(query);
  if (!isUsableSearchQuery(q)) return [];
  const items = filterSuppressedCatalogCards(getCatalogIndex());
  if (!items.length) return [];
  // Always rank whatever we have — aliases need titles present. Callers decide
  // whether a short dump is authoritative enough to skip the bridge.
  return rankCards(items, q, limit);
}

/**
 * Fast catalog search: local snapshot first (when dump is large enough), else
 * bridge `/catalog/unified?q=` with alias expansion (jjk → jujutsu kaisen).
 */
export async function searchCatalogFast(
  query: string,
  limit: number,
): Promise<AnicliReleaseCard[]> {
  const q = clampSearchQuery(query);
  if (!isUsableSearchQuery(q)) return [];

  const indexSize = getCatalogIndex().length;
  const local = searchCatalogSnapshot(q, limit);

  // Full dump: trust local fuzzy + aliases only.
  if (indexSize >= MIN_LOCAL_TITLES && local.length) {
    return tidyCatalogCards(
      filterSuppressedCatalogCards(local as AnicliReleaseCard[]),
    );
  }

  const queries = expandSearchQueries(q);
  const byKey = new Map<string, AnicliReleaseCard>();

  for (const card of local) {
    byKey.set(cardKey(card), card as AnicliReleaseCard);
  }

  for (const qq of queries) {
    const { results } = await fetchUnifiedCatalog({
      page: 1,
      limit: Math.min(Math.max(limit, 1), 48),
      q: qq,
    });
    for (const card of results) {
      const key = cardKey(card);
      if (!byKey.has(key)) byKey.set(key, card);
    }
    if (byKey.size >= limit) break;
  }

  // Queries are unioned by card id, so the same anime can arrive twice
  // (al… from one query, kd… from another) — merge before cutting to `limit`.
  const merged = tidyCatalogCards(
    filterSuppressedCatalogCards(rankCards([...byKey.values()], q, limit * 2)),
  );
  return merged.slice(0, limit);
}
