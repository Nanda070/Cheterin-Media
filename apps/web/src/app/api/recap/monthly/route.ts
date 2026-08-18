import { and, eq, gte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { readCatalogSnapshot, type CatalogSnapshotCard } from "@/lib/catalog/snapshot";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { episodeProgress } from "@/lib/db/schema";

function monthStart(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function monthLabel(d = new Date()) {
  return d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
}

function genresForAnime(
  shikimoriId: number,
  snapshot: CatalogSnapshotCard[],
): string[] {
  const card = snapshot.find((c) => {
    const id =
      typeof c.shikimori_id === "number"
        ? c.shikimori_id
        : typeof c.id === "number"
          ? c.id
          : Number(c.id);
    return id === shikimoriId;
  });
  if (!Array.isArray(card?.genres)) return [];
  return card.genres.filter((g): g is string => typeof g === "string");
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const since = monthStart();
  const rows = getDb()
    .select()
    .from(episodeProgress)
    .where(and(eq(episodeProgress.userId, user.id), gte(episodeProgress.updatedAt, since)))
    .all();

  const episodesWatched = rows.length;
  const secondsTotal = rows.reduce((n, r) => n + (r.seconds || 0), 0);
  const hoursWatched = Math.round((secondsTotal / 3600) * 10) / 10;

  const snap = readCatalogSnapshot();
  const snapshot = snap?.results || [];
  const genreCounts = new Map<string, number>();
  for (const row of rows) {
    for (const g of genresForAnime(row.shikimoriId, snapshot)) {
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
  }
  const topGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));

  const uniqueTitles = new Set(rows.map((r) => r.shikimoriId)).size;

  return NextResponse.json({
    month: monthLabel(),
    episodesWatched,
    uniqueTitles,
    hoursWatched,
    topGenres,
    username: user.username,
  });
}
