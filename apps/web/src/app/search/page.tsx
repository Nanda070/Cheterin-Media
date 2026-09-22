import { AnimeGrid } from "@/components/anime-grid";
import { SearchRecent } from "@/components/search-recent";
import { anicliToAnime } from "@/lib/anicli/client";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import { collapseSearchFranchises } from "@/lib/search/franchise-collapse";
import {
  FRANCHISE_COLLAPSE_COOKIE,
  resolveSearchFranchiseCollapse,
} from "@/lib/search/franchise-pref";
import { clampSearchQuery, isUsableSearchQuery } from "@/lib/search/rank";
import {
  animePoster,
  animeSlug,
  type ShikimoriAnime,
} from "@/lib/shikimori/types";
import { cookies } from "next/headers";

export const metadata = { title: "Поиск" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; studio?: string; franchise?: string }>;
}) {
  const [user, params, cookieStore] = await Promise.all([
    getCurrentUser(),
    searchParams,
    cookies(),
  ]);
  const query = params.q ? clampSearchQuery(params.q) : undefined;
  const studio = params.studio?.trim();

  const collapse = resolveSearchFranchiseCollapse({
    userCollapse: user ? user.searchFranchiseCollapse : null,
    forceMode: params.franchise,
    cookieValue: cookieStore.get(FRANCHISE_COLLAPSE_COOKIE)?.value,
  });

  let items: (ShikimoriAnime & { seasonBadge?: string | null })[] = [];

  if (query && isUsableSearchQuery(query)) {
    const unified = await searchCatalogFast(query, 48);
    let mapped = unified.map(anicliToAnime);
    if (studio) {
      const s = studio.toLowerCase();
      mapped = mapped.filter((a) => {
        const blob = `${a.name || ""} ${a.russian || ""} ${(a.genres || []).map((g) => g.russian || g.name).join(" ")}`.toLowerCase();
        return blob.includes(s);
      });
    }

    if (collapse && mapped.length > 1) {
      const collapsed = collapseSearchFranchises(
        mapped.map((a) => ({
          slug: animeSlug(a),
          title: a.russian || a.name || "Anime",
          titleEn: a.name || null,
          poster: animePoster(a),
        })),
        true,
      );
      const bySlug = new Map(mapped.map((a) => [animeSlug(a), a]));
      const next: (ShikimoriAnime & { seasonBadge?: string | null })[] = [];
      for (const c of collapsed) {
        const anime = bySlug.get(c.slug);
        if (!anime) continue;
        next.push({
          ...anime,
          russian: c.title || anime.russian,
          seasonBadge: c.seasonBadge ?? null,
        });
      }
      items = next.length ? next : mapped;
    } else {
      items = mapped;
    }
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="font-logo text-3xl font-black md:text-4xl">Поиск</h1>
      <form className="mt-5 max-w-xl space-y-3" action="/search" method="get">
        <label className="search-pill">
          <input
            name="q"
            defaultValue={query || ""}
            placeholder="Название, опечатки ок · алиасы (jjk, aot…)"
            autoFocus
          />
        </label>
        <label className="block text-sm text-[var(--muted)]">
          Студия / подсказка (опционально)
          <input
            name="studio"
            defaultValue={studio || ""}
            className="input mt-1 w-full"
            placeholder="Напр. Madhouse"
          />
        </label>
      </form>

      <SearchRecent loggedIn={Boolean(user)} />

      <div className="mt-8">
        {query ? (
          <AnimeGrid items={items} empty="Ничего не найдено" />
        ) : (
          <p className="text-[var(--muted)]">
            Введи запрос — работает без входа. Поддерживаются опечатки и короткие алиасы.
          </p>
        )}
      </div>
    </div>
  );
}
