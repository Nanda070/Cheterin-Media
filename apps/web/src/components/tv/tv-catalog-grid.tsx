"use client";

import Link from "next/link";
import { TvAnimeCard } from "@/components/tv/tv-anime-card";
import { TvFocusGrid } from "@/components/tv/tv-focus-grid";
import { animeSlug, type ShikimoriAnime } from "@/lib/shikimori/types";
import { tvHomeHref } from "@/lib/tv/links";

const COLS = 6;

export function TvCatalogGrid({
  items,
  page,
  hasMore,
}: {
  items: ShikimoriAnime[];
  page: number;
  hasMore: boolean;
}) {
  return (
    <>
      <TvFocusGrid
        cols={COLS}
        label="Каталог аниме"
        className="tv-catalog-grid grid grid-cols-3 gap-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
      >
        {items.map((anime) => (
          <TvAnimeCard key={anime.id} anime={anime} slug={animeSlug(anime)} />
        ))}
      </TvFocusGrid>

      <div className="mt-10 flex items-center justify-center gap-4">
        {page > 1 ? (
          <Link
            href={tvHomeHref(page - 1)}
            data-tv-focus
            className="tv-nav-btn btn btn-ghost px-8 py-4 text-lg"
          >
            ← Назад
          </Link>
        ) : null}
        <span className="text-lg text-[var(--muted)]">Стр. {page}</span>
        {hasMore ? (
          <Link
            href={tvHomeHref(page + 1)}
            data-tv-focus
            className="tv-nav-btn btn btn-ghost px-8 py-4 text-lg"
          >
            Дальше →
          </Link>
        ) : null}
      </div>
    </>
  );
}
