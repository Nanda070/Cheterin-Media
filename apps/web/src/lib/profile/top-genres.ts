import { eq } from "drizzle-orm";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";

/** Derive top 3 genres from the user's list + catalog snapshot genres. */
export function computeTopGenres(userId: string, limit = 3): string[] {
  const lists = getDb()
    .select({
      shikimoriId: userLists.shikimoriId,
      slug: userLists.slug,
      status: userLists.status,
    })
    .from(userLists)
    .where(eq(userLists.userId, userId))
    .all();
  if (!lists.length) return [];

  const snap = readCatalogSnapshot();
  const byId = new Map<number, string[]>();
  const bySlug = new Map<string, string[]>();
  for (const card of snap?.results || []) {
    const genres = (card.genres || []).map((g) => String(g).trim()).filter(Boolean);
    const sid = Number((card as { shikimori_id?: number }).shikimori_id || card.id);
    if (Number.isFinite(sid) && sid > 0) byId.set(sid, genres);
    if (typeof card.slug === "string" && card.slug) bySlug.set(card.slug, genres);
  }

  const counts = new Map<string, number>();
  for (const row of lists) {
    const genres =
      byId.get(row.shikimoriId) || bySlug.get(row.slug) || [];
    const weight =
      row.status === "completed" || row.status === "rewatching"
        ? 2
        : row.status === "watching"
          ? 1.5
          : 1;
    for (const g of genres) {
      const key = g.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + weight);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([g]) => g.charAt(0).toUpperCase() + g.slice(1));
}
