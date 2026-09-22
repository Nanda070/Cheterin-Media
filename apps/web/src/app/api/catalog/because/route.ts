import { NextResponse } from "next/server";
import { loadBecauseShelf } from "@/lib/catalog/because";
import { getCurrentUser } from "@/lib/auth/session";
import { animePoster, animeSlug } from "@/lib/shikimori/types";

export const dynamic = "force-dynamic";

/** Smart shelf: because you finished X → similar genres (+ shared-genre reasons). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const slugHint = url.searchParams.get("slug")?.trim() || "";

  const shelf = loadBecauseShelf({
    userId: user?.id,
    slugHint: slugHint || null,
    hideCompleted: Boolean(user?.hideCompletedCatalog),
    limit: 12,
  });

  if (!shelf) {
    return NextResponse.json({ shelves: [] });
  }

  const reason =
    shelf.reasonGenres.length > 0
      ? `общие жанры: ${shelf.reasonGenres.join(", ")}`
      : "похожие жанры";

  return NextResponse.json({
    becauseOf: {
      slug: shelf.becauseOf.slug,
      title: shelf.becauseOf.title,
      genres: shelf.becauseOf.genres,
    },
    reason,
    shelves: [
      {
        id: "because",
        title: `Потому что вы закончили «${shelf.becauseOf.title}»`,
        subtitle: reason,
        items: shelf.items.map((row) => ({
          slug: animeSlug(row.anime),
          title: row.anime.russian || row.anime.name || animeSlug(row.anime),
          poster: animePoster(row.anime),
          genres: (row.anime.genres || []).map((g) => g.russian || g.name),
          sharedGenres: row.sharedGenres,
          reason: row.sharedGenres.length
            ? `как «${shelf.becauseOf.title}»: ${row.sharedGenres.join(", ")}`
            : reason,
        })),
      },
    ],
  });
}
