import { NextResponse } from "next/server";
import { anilibriaSlug } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Catalog filter helpers:
 * ?provider=anilibria|kodik|both
 * ?evening=1 — finish in one evening (~≤3h total)
 * ?similar=slug&len=shorter|longer
 * ?hideCompleted=1
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") || "").toLowerCase();
  const evening = url.searchParams.get("evening") === "1";
  const similar = url.searchParams.get("similar")?.trim() || "";
  const len = (url.searchParams.get("len") || "").toLowerCase();
  const hideCompleted = url.searchParams.get("hideCompleted") === "1";

  const snap = readCatalogSnapshot();
  let cards = [...(snap?.results || [])];

  const user = await getCurrentUser();
  const completed = new Set<string>();
  if (user && (hideCompleted || user.hideCompletedCatalog || user.quietCatalog)) {
    for (const row of getDb()
      .select({ slug: userLists.slug, status: userLists.status })
      .from(userLists)
      .where(eq(userLists.userId, user.id))
      .all()) {
      if (row.status === "completed") completed.add(row.slug);
    }
  }
  if (user && (hideCompleted || user.hideCompletedCatalog)) {
    cards = cards.filter((c) => {
      const slug = typeof c.slug === "string" ? c.slug : "";
      return !(slug && completed.has(slug));
    });
  }

  if (user?.quietCatalog) {
    cards = cards.filter((c) => !Boolean(c.is_ongoing));
    cards.sort((a, b) => {
      const aDone = completed.has(String(a.slug || "")) ? 0 : 1;
      const bDone = completed.has(String(b.slug || "")) ? 0 : 1;
      return aDone - bDone;
    });
  }

  if (provider === "anilibria" || provider === "kodik" || provider === "both") {
    cards = cards.filter((c) => {
      const sources = (c as { sources?: string[]; providers?: string[] }).sources ||
        (c as { providers?: string[] }).providers ||
        [];
      const lower = sources.map((s) => String(s).toLowerCase());
      const hasA = lower.some((s) => s.includes("anilibria") || s.includes("libria"));
      const hasK = lower.some((s) => s.includes("kodik"));
      // Fallback: snapshot may not include providers — use id heuristics / assume both available for ongoing
      if (!lower.length) {
        if (provider === "both") return true;
        return true; // soft: show all when metadata missing
      }
      if (provider === "anilibria") return hasA;
      if (provider === "kodik") return hasK;
      return hasA && hasK;
    });
  }

  if (evening) {
    const slotRaw = Number(url.searchParams.get("slot") || "180");
    const slot = slotRaw === 45 || slotRaw === 90 || slotRaw === 180 ? slotRaw : 180;
    const excludeOngoing = url.searchParams.get("noOngoing") === "1" || Boolean(user?.eveningExcludeOngoing);
    cards = cards.filter((c) => {
      if (excludeOngoing && Boolean(c.is_ongoing)) return false;
      const eps = Number((c as { episodes?: number }).episodes || 0) || 12;
      const mins = Number((c as { episode_duration?: number }).episode_duration || 24);
      return eps * mins <= (user?.eveningSlotMin && !url.searchParams.get("slot") ? user.eveningSlotMin : slot);
    });
  }

  if (similar) {
    const seed = cards.find((c) => c.slug === similar) || snap?.results?.find((c) => c.slug === similar);
    if (seed) {
      const seedEps =
        Number((seed as { episodes?: number }).episodes || 0) ||
        Number((seed as { episodes_aired?: number }).episodes_aired || 0) ||
        12;
      const seedGenres = (seed.genres || []).map((g) => String(g).toLowerCase());
      cards = (snap?.results || [])
        .filter((c) => c.slug !== similar)
        .map((c) => {
          const eps =
            Number((c as { episodes?: number }).episodes || 0) ||
            Number((c as { episodes_aired?: number }).episodes_aired || 0) ||
            12;
          const genres = (c.genres || []).map((g) => String(g).toLowerCase());
          const overlap = seedGenres.filter((g) => genres.includes(g)).length;
          return { c, eps, overlap };
        })
        .filter(({ eps, overlap }) => {
          if (overlap < 1) return false;
          if (len === "shorter") return eps < seedEps;
          if (len === "longer") return eps > seedEps;
          return true;
        })
        .sort((a, b) => b.overlap - a.overlap)
        .slice(0, 24)
        .map(({ c }) => c);
    }
  }

  const items = cards.slice(0, 48).map((c) => {
    const slug =
      typeof c.slug === "string" && c.slug
        ? c.slug
        : anilibriaSlug({ id: c.id, title: c.title, title_en: c.title_en });
    return {
      slug,
      title: c.title || c.title_en || slug,
      poster: c.poster || null,
      episodes: (c as { episodes?: number }).episodes || null,
      genres: c.genres || [],
    };
  });

  return NextResponse.json({ items, count: items.length });
}
