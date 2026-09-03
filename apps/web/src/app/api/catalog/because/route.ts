import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { anilibriaSlug } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** Smart shelf: because you finished X → similar genres. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const slugHint = url.searchParams.get("slug")?.trim() || "";
  const snap = readCatalogSnapshot();
  const results = snap?.results || [];
  if (!results.length) {
    return NextResponse.json({ shelves: [] });
  }

  let seed = results.find((c) => c.slug === slugHint) || null;
  if (!seed && user) {
    const finished = getDb()
      .select()
      .from(userLists)
      .where(and(eq(userLists.userId, user.id), eq(userLists.status, "completed")))
      .orderBy(desc(userLists.updatedAt))
      .limit(1)
      .get();
    if (finished) {
      seed =
        results.find(
          (c) =>
            c.slug === finished.slug ||
            Number((c as { shikimori_id?: number }).shikimori_id) === finished.shikimoriId,
        ) || null;
    }
  }
  if (!seed) {
    seed = results[0]!;
  }

  const seedGenres = (seed.genres || []).map((g) => String(g).toLowerCase());
  const completedSlugs = new Set<string>();
  if (user) {
    for (const row of getDb()
      .select({ slug: userLists.slug, status: userLists.status })
      .from(userLists)
      .where(eq(userLists.userId, user.id))
      .all()) {
      if (row.status === "completed") completedSlugs.add(row.slug);
    }
  }

  const hideCompleted = Boolean(user?.hideCompletedCatalog);
  const because = results
    .filter((c) => {
      const cSlug = typeof c.slug === "string" ? c.slug : "";
      if (cSlug && cSlug === seed!.slug) return false;
      if (hideCompleted && cSlug && completedSlugs.has(cSlug)) return false;
      const genres = (c.genres || []).map((g) => String(g).toLowerCase());
      return seedGenres.some((g) => genres.includes(g));
    })
    .slice(0, 12)
    .map(cardOut);

  const seedSlug =
    typeof seed.slug === "string" && seed.slug
      ? seed.slug
      : anilibriaSlug({
          id: (seed.id as string | number | null | undefined) ?? "0",
          title: seed.title ?? undefined,
          title_en: seed.title_en ?? undefined,
        });

  return NextResponse.json({
    becauseOf: {
      slug: seedSlug,
      title: String(seed.title || seed.title_en || "Тайтл"),
    },
    shelves: [
      {
        id: "because",
        title: `Потому что вы закончили «${seed.title || seed.title_en || "…"}»`,
        items: because,
      },
    ],
  });
}

function cardOut(c: {
  slug?: string | null;
  title?: string | null;
  title_en?: string | null;
  poster?: string | null;
  id?: unknown;
  shikimori_id?: unknown;
  genres?: unknown;
}) {
  const slug =
    typeof c.slug === "string" && c.slug
      ? c.slug
      : anilibriaSlug({
          id: (c.id as string | number | null | undefined) ?? "0",
          title: c.title ?? undefined,
          title_en: c.title_en ?? undefined,
        });
  return {
    slug,
    title: c.title || c.title_en || slug,
    poster: c.poster || null,
    genres: c.genres || [],
  };
}
