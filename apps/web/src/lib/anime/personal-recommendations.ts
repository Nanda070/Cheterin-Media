import { and, eq, inArray } from "drizzle-orm";
import { anicliToAnime } from "@/lib/anicli/client";
import { filterAdultAnime, isAdultGenreName } from "@/lib/anime/adult";
import { loadHomeRecommendations } from "@/lib/anime/recommendations";
import { getCachedCatalogPage } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists } from "@/lib/db/schema";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

function genreOverlap(have: Set<string>, genres: string[] | null | undefined): number {
  if (!genres?.length) return 0;
  let n = 0;
  for (const g of genres) {
    const key = String(g).toLowerCase();
    if (have.has(key)) n += 1;
  }
  return n;
}

/**
 * Personal «По твоему вкусу» from lists + watch history vs catalog snapshot.
 * Never hammers the bridge — snapshot only; falls back to popular.
 */
export async function loadPersonalRecommendations(
  userId: string | null | undefined,
  opts?: { limit?: number; allowAdult?: boolean },
): Promise<{ items: ShikimoriAnime[]; personalized: boolean }> {
  const limit = Math.min(Math.max(opts?.limit ?? 18, 1), 24);
  const allowAdult = opts?.allowAdult ?? false;

  if (!userId) {
    const items = await loadHomeRecommendations(limit, { allowAdult });
    return { items, personalized: false };
  }

  const db = getDb();
  const listRows = db
    .select()
    .from(userLists)
    .where(
      and(
        eq(userLists.userId, userId),
        inArray(userLists.status, ["watching", "completed", "rewatching"]),
      ),
    )
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 40);

  const progressRows = db
    .select()
    .from(episodeProgress)
    .where(eq(episodeProgress.userId, userId))
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 24);

  const ownedIds = new Set<number>([
    ...listRows.map((r) => r.shikimoriId),
    ...progressRows.map((r) => r.shikimoriId),
  ]);

  if (!ownedIds.size) {
    const items = await loadHomeRecommendations(limit, { allowAdult });
    return { items, personalized: false };
  }

  const snap = getCachedCatalogPage({
    page: 1,
    limit: 48,
    maxAgeMs: 6 * 60 * 60 * 1000,
  });
  if (!snap?.results?.length) {
    const items = await loadHomeRecommendations(limit, { allowAdult });
    return { items, personalized: false };
  }

  const genreCounts = new Map<string, number>();
  for (const card of snap.results) {
    const sid = Number(
      (card as { shikimori_id?: number | string }).shikimori_id ?? card.id,
    );
    if (!ownedIds.has(sid)) continue;
    for (const g of card.genres || []) {
      const name = String(g).trim();
      if (!name) continue;
      if (!allowAdult && isAdultGenreName(name)) continue;
      const key = name.toLowerCase();
      genreCounts.set(key, (genreCounts.get(key) || 0) + 1);
    }
  }

  const taste = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([g]) => g);

  if (!taste.length) {
    const items = await loadHomeRecommendations(limit, { allowAdult });
    return { items, personalized: false };
  }

  const have = new Set(taste);
  const scored = snap.results
    .map((card) => {
      const anime = anicliToAnime(card);
      const sid = Number(anime.id);
      const overlap = genreOverlap(have, card.genres);
      const score =
        anime.score != null && Number.isFinite(Number(anime.score))
          ? Number(anime.score)
          : 0;
      return { anime, sid, overlap, score };
    })
    .filter((row) => row.overlap > 0 && !ownedIds.has(row.sid))
    .sort((a, b) => b.overlap - a.overlap || b.score - a.score);

  let items = filterAdultAnime(
    scored.map((r) => r.anime),
    allowAdult,
  ).slice(0, limit);

  if (items.length < 6) {
    const fallback = await loadHomeRecommendations(limit, { allowAdult });
    const seen = new Set(items.map((i) => String(i.id)));
    for (const f of fallback) {
      if (seen.has(String(f.id)) || ownedIds.has(Number(f.id))) continue;
      items.push(f);
      if (items.length >= limit) break;
    }
  }

  return { items: items.slice(0, limit), personalized: items.length > 0 };
}
