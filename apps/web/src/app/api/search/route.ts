import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import {
  clampSearchQuery,
  isUsableSearchQuery,
  type SearchSuggestion,
} from "@/lib/search/rank";
import { collapseSearchFranchises } from "@/lib/search/franchise-collapse";
import {
  FRANCHISE_COLLAPSE_COOKIE,
  resolveSearchFranchiseCollapse,
} from "@/lib/search/franchise-pref";
import { rememberSearchQuery } from "@/lib/search/server-history";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

type CharacterHint = {
  id: number;
  name: string;
  animeTitle?: string | null;
};

function cardSlug(card: {
  id?: string | number;
  slug?: string;
  title?: string;
  title_en?: string;
}): string {
  const existing = String(card.slug || "").trim();
  if (existing) return existing;
  const raw = card.title_en || card.title || "anime";
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const id = card.id != null ? String(card.id) : "0";
  return `${base || "anime"}-${id}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = clampSearchQuery(searchParams.get("q"));
  const studio = (searchParams.get("studio") || "").trim().toLowerCase();
  const limitRaw = Number(searchParams.get("limit") || "8");
  const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 8, 1), 16);
  const forceMode = searchParams.get("franchise"); // flat | collapse | omit=pref

  if (!isUsableSearchQuery(q)) {
    return NextResponse.json({
      results: [] as SearchSuggestion[],
      characterHints: [] as CharacterHint[],
      franchiseCollapse: false,
    });
  }

  const user = await getCurrentUser();
  if (user) {
    try {
      rememberSearchQuery(user.id, q);
    } catch {
      /* ignore */
    }
  }

  let cards = await searchCatalogFast(q, Math.max(limit, 24));

  if (studio) {
    cards = cards.filter((c) => {
      const blob = `${c.title || ""} ${c.title_en || ""} ${(c.genres || []).join(" ")}`.toLowerCase();
      return blob.includes(studio);
    });
  }

  const ranked = cards.slice(0, Math.max(limit * 2, 16));

  // Keep mapping resilient — never throw away hits on slug helper failures.
  const flat: SearchSuggestion[] = [];
  for (const card of ranked) {
    try {
      flat.push({
        slug: cardSlug(card),
        title: card.title || card.title_en || "Anime",
        titleEn: card.title_en || null,
        poster: card.poster || null,
      });
    } catch {
      /* skip bad card */
    }
  }

  const cookieStore = await cookies();
  const collapse = resolveSearchFranchiseCollapse({
    userCollapse: user ? user.searchFranchiseCollapse : null,
    forceMode,
    cookieValue: cookieStore.get(FRANCHISE_COLLAPSE_COOKIE)?.value,
  });

  let results = flat;
  if (collapse && flat.length) {
    const collapsed = collapseSearchFranchises(flat, true);
    results = collapsed.length ? collapsed : flat;
  }

  return NextResponse.json({
    results: results.slice(0, limit),
    characterHints: [] as CharacterHint[],
    franchiseCollapse: collapse,
  });
}
