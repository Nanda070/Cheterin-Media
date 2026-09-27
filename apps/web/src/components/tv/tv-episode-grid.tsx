"use client";

import Link from "next/link";
import { TvFocusGrid } from "@/components/tv/tv-focus-grid";
import { tvWatchHref } from "@/lib/tv/links";

const COLS = 8;

export function TvEpisodeGrid({
  slug,
  episodeCount,
  primaryEpisode = 1,
}: {
  slug: string;
  episodeCount: number;
  primaryEpisode?: number;
}) {
  if (episodeCount <= 0) {
    return (
      <p className="mt-4 text-lg text-[var(--muted)]">
        Список серий пока недоступен. Можно открыть первую серию, если источник
        появится позже.
      </p>
    );
  }

  const episodes = Array.from({ length: episodeCount }, (_, i) => i + 1);

  return (
    <TvFocusGrid
      cols={COLS}
      label="Серии"
      className="tv-episode-grid mt-6 grid grid-cols-4 gap-3 sm:grid-cols-6 md:grid-cols-8"
    >
      {episodes.map((ep) => (
        <Link
          key={ep}
          href={tvWatchHref(slug, ep)}
          data-tv-focus
          className={
            ep === primaryEpisode
              ? "tv-ep-btn tv-ep-btn-primary"
              : "tv-ep-btn"
          }
        >
          {ep}
        </Link>
      ))}
    </TvFocusGrid>
  );
}
