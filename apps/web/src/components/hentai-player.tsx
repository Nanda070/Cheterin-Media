"use client";

import Hls from "hls.js";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HanimeStream } from "@/lib/hanime/client";
import { dedupeHanimeStreams } from "@/lib/hanime/streams";
import { proxiedHlsUrl } from "@/lib/media";
import {
  bindHlsRecovery,
  destroyHls,
  HLS_FAST,
  withCacheBust,
} from "@/lib/player/hls";
import {
  applyPlayerVolume,
  setPlayerVolumePrefs,
} from "@/lib/player/volume";
import { shouldPreferNativeHls } from "@/lib/player/apple";

function isMp4Stream(stream: HanimeStream | null) {
  if (!stream?.url) return false;
  if (stream.kind === "mp4") return true;
  if (stream.kind === "hls") return false;
  const path = stream.url.split("?")[0].toLowerCase();
  return path.endsWith(".mp4") || path.endsWith(".webm");
}

export function HentaiPlayer({
  title,
  slug,
  poster,
  streams,
  episodes,
}: {
  title: string;
  slug: string;
  poster?: string | null;
  streams: HanimeStream[];
  streamError?: string | null;
  episodes: { slug: string; name: string }[];
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const recoveryRef = useRef<{ dispose: () => void } | null>(null);

  const playable = useMemo(
    () => dedupeHanimeStreams(streams.filter((s) => s.url)),
    [streams],
  );
  const [qualityIdx, setQualityIdx] = useState(() => {
    if (!playable.length) return 0;
    let best = 0;
    for (let i = 1; i < playable.length; i++) {
      if ((playable[i].height || 0) > (playable[best].height || 0)) best = i;
    }
    return best;
  });
  const [error, setError] = useState<string | null>(null);

  const active = playable[qualityIdx] || playable[0] || null;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !active?.url) return;

    setError(null);
    recoveryRef.current?.dispose();
    recoveryRef.current = null;
    destroyHls(hlsRef.current);
    hlsRef.current = null;

    const src = proxiedHlsUrl(active.url);
    const mp4 = isMp4Stream(active);

    if (mp4 || shouldPreferNativeHls(video)) {
      video.src = src;
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }

    if (Hls.isSupported()) {
      const hls = new Hls({ ...HLS_FAST });
      hlsRef.current = hls;
      hls.loadSource(withCacheBust(src));
      hls.attachMedia(video);
      recoveryRef.current = bindHlsRecovery(hls, {
        onExhausted: () => setError("Не удалось загрузить поток"),
      });
      return () => {
        recoveryRef.current?.dispose();
        recoveryRef.current = null;
        destroyHls(hls);
        hlsRef.current = null;
      };
    }

    setError("HLS не поддерживается в этом браузере");
  }, [active?.url, active?.kind, qualityIdx]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    applyPlayerVolume(video);
  }, []);

  return (
    <div className="page-wrap py-6 md:py-10">
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-[var(--muted)]">
        <Link href="/hentai" className="hover:text-white">
          18+ каталог
        </Link>
        <span aria-hidden>/</span>
        <Link
          href={`/hentai/${encodeURIComponent(slug)}`}
          className="hover:text-white"
        >
          {title}
        </Link>
      </div>

      <h1 className="font-logo text-2xl font-black md:text-3xl">{title}</h1>

      <div className="mt-5 overflow-hidden rounded-2xl border border-[var(--card-border)] bg-black">
        {active ? (
          <video
            ref={videoRef}
            className="aspect-video w-full bg-black"
            controls
            playsInline
            poster={poster || undefined}
            onVolumeChange={(e) => {
              const v = e.currentTarget;
              setPlayerVolumePrefs(v.volume, v.muted);
            }}
          />
        ) : (
          <div className="flex aspect-video flex-col items-center justify-center gap-4 bg-[#0a0a0a] p-6 text-center">
            <p className="max-w-md text-sm text-[var(--muted)]">
              Этот источник сейчас не отдаёт поток. В каталоге 18+ есть тайтлы
              с озвучкой, которые воспроизводятся как обычное аниме.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link href="/hentai" className="btn btn-primary text-sm">
                К каталогу 18+
              </Link>
            </div>
          </div>
        )}
      </div>

      {error ? (
        <p className="mt-3 text-sm text-[var(--danger)]">{error}</p>
      ) : null}

      {playable.length > 1 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {playable.map((s, i) => (
            <button
              key={`${s.height}-${s.url}`}
              type="button"
              className={
                i === qualityIdx
                  ? "btn btn-primary px-3 py-1.5 text-xs"
                  : "btn btn-ghost px-3 py-1.5 text-xs"
              }
              onClick={() => setQualityIdx(i)}
            >
              {s.height ? `${s.height}p` : `Q${i + 1}`}
            </button>
          ))}
        </div>
      ) : null}

      {episodes.length > 1 ? (
        <section className="mt-10">
          <h2 className="section-title">
            <span className="section-bar" />
            Эпизоды франшизы
          </h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {episodes.map((ep) => {
              const activeEp = ep.slug === slug;
              return (
                <Link
                  key={ep.slug}
                  href={`/watch/hentai/${encodeURIComponent(ep.slug)}`}
                  className={
                    activeEp
                      ? "rounded-xl border border-[var(--accent)]/50 bg-[var(--accent)]/10 px-3 py-3 text-sm font-semibold"
                      : "rounded-xl border border-[var(--card-border)] bg-[var(--background-second)] px-3 py-3 text-sm hover:border-[var(--accent)]/40"
                  }
                >
                  {ep.name}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
