"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TvFocusGrid } from "@/components/tv/tv-focus-grid";
import { tvTitleHref, tvWatchHref } from "@/lib/tv/links";

function findPlayerVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>(".tv-watch-stage video");
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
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
  const [hasVideo, setHasVideo] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  const syncFromVideo = useCallback(() => {
    const v = findPlayerVideo();
    if (!v) {
      setHasVideo(false);
      setPlaying(false);
      setCurrent(0);
      setDuration(0);
      return;
    }
    setHasVideo(true);
    setPlaying(!v.paused);
    setCurrent(v.currentTime);
    setDuration(Number.isFinite(v.duration) ? v.duration : 0);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) syncFromVideo();
    });
    const id = window.setInterval(syncFromVideo, 500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [syncFromVideo]);

  useEffect(() => {
    const stage = document.querySelector(".tv-watch-stage");
    if (!stage) return;

    const onMedia = () => syncFromVideo();
    stage.addEventListener("play", onMedia, true);
    stage.addEventListener("pause", onMedia, true);
    stage.addEventListener("timeupdate", onMedia, true);
    stage.addEventListener("loadedmetadata", onMedia, true);
    stage.addEventListener("durationchange", onMedia, true);

    const mo = new MutationObserver(() => syncFromVideo());
    mo.observe(stage, { childList: true, subtree: true });

    return () => {
      stage.removeEventListener("play", onMedia, true);
      stage.removeEventListener("pause", onMedia, true);
      stage.removeEventListener("timeupdate", onMedia, true);
      stage.removeEventListener("loadedmetadata", onMedia, true);
      stage.removeEventListener("durationchange", onMedia, true);
      mo.disconnect();
    };
  }, [syncFromVideo]);

  const togglePlay = () => {
    const v = findPlayerVideo();
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
    syncFromVideo();
  };

  const seekBy = (delta: number) => {
    const v = findPlayerVideo();
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration - 0.25, v.currentTime + delta));
    syncFromVideo();
  };

  const prevEp = episode > 1 ? episode - 1 : null;
  const nextEp =
    episodesTotal > 0 && episode < episodesTotal
      ? episode + 1
      : episode >= 1
        ? episode + 1
        : null;

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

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

      {!hasVideo ? (
        <p className="tv-dock-embed-note mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-base text-amber-100/95">
          Сейчас открыт встроенный плеер (iframe): пульт не управляет воспроизведением.
          Выберите источник с прямым HLS-потоком в меню плеера — тогда кнопки ниже заработают.
        </p>
      ) : (
        <div className="tv-dock-progress mb-4">
          <div className="mb-2 flex items-baseline justify-between gap-3 text-base tabular-nums text-white">
            <span aria-live="polite">{playing ? "Воспроизведение" : "Пауза"}</span>
            <span className="text-[var(--muted)]">
              {formatClock(current)}
              {" / "}
              {formatClock(duration)}
            </span>
          </div>
          <div
            className="tv-dock-progress-track"
            role="progressbar"
            aria-valuenow={Math.round(progressPct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Прогресс серии"
          >
            <div className="tv-dock-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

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
          disabled={!hasVideo}
          onClick={() => seekBy(-10)}
        >
          −10 сек
        </button>

        <button
          type="button"
          data-tv-focus
          className="tv-dock-btn tv-dock-btn-primary"
          disabled={!hasVideo}
          onClick={togglePlay}
        >
          {hasVideo ? (playing ? "Пауза" : "Play") : "Play / Pause"}
        </button>

        <button
          type="button"
          data-tv-focus
          className="tv-dock-btn"
          disabled={!hasVideo}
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
