import { Suspense } from "react";
import { TvAnimeCard } from "@/components/tv/tv-anime-card";
import { TvFocusGrid } from "@/components/tv/tv-focus-grid";
import { TvSearchForm } from "@/components/tv/tv-search-form";
import { anicliToAnime } from "@/lib/anicli/client";
import { searchCatalogFast } from "@/lib/catalog/search";
import { clampSearchQuery, isUsableSearchQuery } from "@/lib/search/rank";
import { animeSlug, type ShikimoriAnime } from "@/lib/shikimori/types";

export const metadata = {
  title: "TV · Поиск",
};

const COLS = 6;
const SEARCH_LIMIT = 48;

export default async function TvSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const query = params.q ? clampSearchQuery(params.q) : undefined;

  let items: ShikimoriAnime[] = [];
  if (query && isUsableSearchQuery(query)) {
    const unified = await searchCatalogFast(query, SEARCH_LIMIT);
    items = unified.map(anicliToAnime);
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="font-logo text-4xl font-black tracking-tight md:text-5xl">
          Поиск
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-[var(--muted)]">
          Крупное поле ввода под пульт. Опечатки и короткие алиасы поддерживаются.
        </p>
      </div>

      <Suspense fallback={null}>
        <TvSearchForm defaultQuery={query} />
      </Suspense>

      <div className="mt-10">
        {query ? (
          items.length > 0 ? (
            <TvFocusGrid
              cols={COLS}
              label="Результаты поиска"
              autofocus={false}
              className="tv-catalog-grid grid grid-cols-3 gap-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
            >
              {items.map((anime) => (
                <TvAnimeCard key={anime.id} anime={anime} slug={animeSlug(anime)} />
              ))}
            </TvFocusGrid>
          ) : (
            <p className="text-xl text-[var(--muted)]">Ничего не найдено.</p>
          )
        ) : (
          <p className="text-xl text-[var(--muted)]">
            Введи запрос и нажми «Искать».
          </p>
        )}
      </div>
    </div>
  );
}
