"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import { TvFocusGrid } from "@/components/tv/tv-focus-grid";
import { tvTitleHref, tvWatchHref } from "@/lib/tv/links";

function findPlayerVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>(".tv-watch-stage video");
}

/**
 * Large D-pad dock under the player: play/pause, seek, prev/next episode.
 * Talks to the WatchPlayer <video> in the stage above.
 */
export function TvPlayerDock({
  slug,
  episode,
  episodesTotal,
  title,
}: {
  slug: string;
  episode: number;
  episodesTotal: number;
  title: string;
}) {
  const playingRef = useRef(false);

  const syncPlaying = useCallback(() => {
    const v = findPlayerVideo();
    playingRef.current = Boolean(v && !v.paused);
  }, []);

  useEffect(() => {
    const id = window.setInterval(syncPlaying, 800);
    return () => window.clearInterval(id);
  }, [syncPlaying]);

  const togglePlay = () => {
    const v = findPlayerVideo();
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
    syncPlaying();
  };

  const seekBy = (delta: number) => {
    const v = findPlayerVideo();
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration - 0.25, v.currentTime + delta));
  };

  const prevEp = episode > 1 ? episode - 1 : null;
  const nextEp =
    episodesTotal > 0 && episode < episodesTotal
      ? episode + 1
      : episode >= 1
        ? episode + 1
        : null;

  return (
    <div className="tv-player-dock mt-6 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--muted)]">Сейчас</p>
          <h2 className="text-xl font-bold text-white">
            {title} · серия {episode}
          </h2>
        </div>
        <Link
          href={tvTitleHref(slug)}
          data-tv-focus
          className="tv-nav-btn btn btn-ghost px-5 py-3 text-base"
        >
          К сериям
        </Link>
      </div>

      <TvFocusGrid
        cols={5}
        autofocus
        label="Управление плеером"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5"
      >
        {prevEp ? (
          <Link
            href={tvWatchHref(slug, prevEp)}
            data-tv-focus
            className="tv-dock-btn"
          >
            ← Серия {prevEp}
          </Link>
        ) : (
          <span className="tv-dock-btn tv-dock-btn-disabled" aria-disabled>
            ← Серия
          </span>
        )}

        <button
          type="button"
          data-tv-focus
          className="tv-dock-btn"
          onClick={() => seekBy(-10)}
        >
          −10 сек
        </button>

        <button
          type="button"
          data-tv-focus
          className="tv-dock-btn tv-dock-btn-primary"
          onClick={togglePlay}
        >
          Play / Pause
        </button>

        <button
          type="button"
          data-tv-focus
          className="tv-dock-btn"
          onClick={() => seekBy(10)}
        >
          +10 сек
        </button>

        {nextEp ? (
          <Link
            href={tvWatchHref(slug, nextEp)}
            data-tv-focus
            className="tv-dock-btn"
          >
            Серия {nextEp} →
          </Link>
        ) : (
          <span className="tv-dock-btn tv-dock-btn-disabled" aria-disabled>
            Серия →
          </span>
        )}
      </TvFocusGrid>

      <p className="mt-4 text-sm text-[var(--muted)]">
        Пульт: стрелки по кнопкам · OK — действие · Play/Pause на пульте тоже
        доходит до плеера.
      </p>
    </div>
  );
}
