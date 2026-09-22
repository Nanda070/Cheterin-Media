import { and, desc, eq } from "drizzle-orm";
import { anicliToAnime, type AnicliReleaseCard } from "@/lib/anicli/client";
import { readCatalogSnapshot, type CatalogSnapshotCard } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

export type BecauseSeed = {
  slug: string;
  title: string;
  genres: string[];
};

export type BecauseItem = {
  anime: ShikimoriAnime;
  /** Genres shared with the seed (for UI explanations). */
  sharedGenres: string[];
  overlap: number;
};

export type BecauseShelf = {
  becauseOf: BecauseSeed;
  /** Top shared genres used in the shelf subtitle. */
  reasonGenres: string[];
  items: BecauseItem[];
};

function cardGenres(card: CatalogSnapshotCard): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const g of card.genres || []) {
    const name = String(g || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function sharedGenreLabels(seed: string[], candidate: string[]): string[] {
  const have = new Set(seed.map((g) => g.toLowerCase()));
  const out: string[] = [];
  for (const g of candidate) {
    if (have.has(g.toLowerCase())) out.push(g);
  }
  return out;
}

function cardSlug(card: CatalogSnapshotCard): string {
  if (typeof card.slug === "string" && card.slug) return card.slug;
  const anime = anicliToAnime(card as AnicliReleaseCard);
  return String(anime.id || card.id || "");
}

/**
 * «Потому что вы закончили X» — genre-overlap shelf from catalog snapshot.
 * Soft: empty when snapshot missing. Voice filter SKIP — cards have no voice field.
 */
export function loadBecauseShelf(opts: {
  userId?: string | null;
  slugHint?: string | null;
  hideCompleted?: boolean;
  limit?: number;
}): BecauseShelf | null {
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 24);
  const snap = readCatalogSnapshot();
  const results = snap?.results || [];
  if (!results.length) return null;

  let seed = opts.slugHint
    ? results.find((c) => cardSlug(c) === opts.slugHint) || null
    : null;

  if (!seed && opts.userId) {
    const finished = getDb()
      .select()
      .from(userLists)
      .where(and(eq(userLists.userId, opts.userId), eq(userLists.status, "completed")))
      .orderBy(desc(userLists.updatedAt))
      .limit(1)
      .get();
    if (finished) {
      seed =
        results.find(
          (c) =>
            cardSlug(c) === finished.slug ||
            Number((c as { shikimori_id?: number }).shikimori_id) === finished.shikimoriId,
        ) || null;
    }
  }
  if (!seed) seed = results[0]!;

  const seedGenres = cardGenres(seed);
  const seedSlug = cardSlug(seed);
  const seedTitle = String(seed.title || seed.title_en || "Тайтл");

  const completedSlugs = new Set<string>();
  if (opts.userId && opts.hideCompleted) {
    for (const row of getDb()
      .select({ slug: userLists.slug, status: userLists.status })
      .from(userLists)
      .where(eq(userLists.userId, opts.userId))
      .all()) {
      if (row.status === "completed") completedSlugs.add(row.slug);
    }
  }

  const scored: BecauseItem[] = [];
  for (const c of results) {
    const cSlug = cardSlug(c);
    if (cSlug && cSlug === seedSlug) continue;
    if (opts.hideCompleted && cSlug && completedSlugs.has(cSlug)) continue;
    const genres = cardGenres(c);
    const shared = sharedGenreLabels(seedGenres, genres);
    if (!shared.length) continue;
    const anime = anicliToAnime(c as AnicliReleaseCard);
    const score =
      anime.score != null && Number.isFinite(Number(anime.score))
        ? Number(anime.score)
        : 0;
    scored.push({
      anime,
      sharedGenres: shared.slice(0, 4),
      overlap: shared.length + score / 100,
    });
  }

  scored.sort((a, b) => b.overlap - a.overlap);
  const items = scored.slice(0, limit);

  const reasonCounts = new Map<string, number>();
  for (const item of items) {
    for (const g of item.sharedGenres) {
      const key = g.toLowerCase();
      reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
    }
  }
  const reasonGenres = [...reasonCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key]) => {
      const hit = items
        .flatMap((i) => i.sharedGenres)
        .find((g) => g.toLowerCase() === key);
      return hit || key;
    });

  return {
    becauseOf: {
      slug: seedSlug,
      title: seedTitle,
      genres: seedGenres,
    },
    reasonGenres,
    items,
  };
}
