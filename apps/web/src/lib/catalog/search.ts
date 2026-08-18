import {
  fetchUnifiedCatalog,
  type AnicliReleaseCard,
} from "@/lib/anicli/client";
import { getCatalogIndex, type CatalogSnapshotCard } from "@/lib/catalog/snapshot";
import { sortByFuzzyTitleMatch } from "@/lib/search/fuzzy";

/** Need a real dump (not a single browse page) before trusting local search. */
const MIN_LOCAL_TITLES = 200;

function rankCards<T extends { title?: string; title_en?: string }>(
  items: T[],
  query: string,
  limit: number,
): T[] {
  return sortByFuzzyTitleMatch(items, query, (card) => [
    card.title,
    card.title_en,
  ]).slice(0, limit);
}

/** Sync search against the on-disk snapshot (in-memory after first read). */
export function searchCatalogSnapshot(
  query: string,
  limit: number,
): CatalogSnapshotCard[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const items = getCatalogIndex();
  if (items.length < MIN_LOCAL_TITLES) return [];
  return rankCards(items, q, limit);
}

/**
 * Fast catalog search: local snapshot first, else bridge in-memory `/catalog/unified?q=`
 * (does not fan out to live AniLibria/Kodik/Alloha).
 */
export async function searchCatalogFast(
  query: string,
  limit: number,
): Promise<AnicliReleaseCard[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const local = searchCatalogSnapshot(q, limit);
  if (local.length) return local as AnicliReleaseCard[];

  const { results } = await fetchUnifiedCatalog({
    page: 1,
    limit: Math.min(Math.max(limit, 1), 48),
    q,
  });
  return rankCards(results, q, limit);
}
