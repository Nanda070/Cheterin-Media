"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ShortCard } from "@/lib/shorts/serialize";
import { stripHashtags, youtubeEmbedSrc } from "@/lib/shorts/serialize";

type FeedResponse = {
  items: ShortCard[];
  nextCursor: string | null;
};

type YtPlayer = {
  destroy: () => void;
  setPlaybackQuality?: (q: string) => void;
  setPlaybackQualityRange?: (min: string, max: string) => void;
  playVideo?: () => void;
};

type YtNamespace = {
  Player: new (
    el: HTMLElement | string,
    opts: {
      events?: {
        onReady?: (e: { target: YtPlayer }) => void;
        onStateChange?: (e: { data: number; target: YtPlayer }) => void;
      };
    },
  ) => YtPlayer;
  PlayerState?: { PLAYING: number };
};

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function loadYoutubeApi(): Promise<YtNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("no window"));
  }
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    if (!document.getElementById("yt-iframe-api")) {
      const s = document.createElement("script");
      s.id = "yt-iframe-api";
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
    const t = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(t);
        resolve(window.YT);
      }
    }, 50);
  });
}

function prefer720(player: YtPlayer) {
  try {
    player.setPlaybackQualityRange?.("hd720", "hd720");
  } catch {
    /* ignore */
  }
  try {
    player.setPlaybackQuality?.("hd720");
  } catch {
    /* ignore */
  }
}

export function ShortsFeed({
  initialItems,
  initialCursor,
  focusPublicId,
  siteOrigin,
}: {
  initialItems: ShortCard[];
  initialCursor: string | null;
  focusPublicId?: string | null;
  siteOrigin: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [activeIdx, setActiveIdx] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerRef = useRef<YtPlayer | null>(null);

  const active = items[activeIdx] || null;

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/shorts?limit=12&cursor=${encodeURIComponent(cursor)}`);
      if (!res.ok) return;
      const data = (await res.json()) as FeedResponse;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.publicId));
        return [...prev, ...data.items.filter((i) => !seen.has(i.publicId))];
      });
      setCursor(data.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let best: { idx: number; ratio: number } | null = null;
        for (const entry of entries) {
          const idx = Number((entry.target as HTMLElement).dataset.idx);
          if (!Number.isFinite(idx)) continue;
          if (!best || entry.intersectionRatio > best.ratio) {
            best = { idx, ratio: entry.intersectionRatio };
          }
        }
        if (best && best.ratio > 0.55) {
          setActiveIdx(best.idx);
          if (best.idx >= items.length - 3) void loadMore();
        }
      },
      { root, threshold: [0.55, 0.75, 0.9] },
    );

    cardRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [items, loadMore]);

  useEffect(() => {
    if (!focusPublicId || !items.length) return;
    const idx = items.findIndex((i) => i.publicId === focusPublicId);
    if (idx < 0) return;
    const el = cardRefs.current[idx];
    if (el) el.scrollIntoView({ behavior: "auto", block: "start" });
    setActiveIdx(idx);
  }, [focusPublicId, items]);

  useEffect(() => {
    const iframe = iframeRef.current;
    const videoId = active?.externalId;
    if (!iframe || !videoId) return;

    let cancelled = false;
    playerRef.current?.destroy();
    playerRef.current = null;

    void loadYoutubeApi().then((YT) => {
      if (cancelled || !iframeRef.current) return;
      playerRef.current = new YT.Player(iframeRef.current, {
        events: {
          onReady: (e) => {
            prefer720(e.target);
            e.target.playVideo?.();
          },
          onStateChange: (e) => {
            if (e.data === YT.PlayerState?.PLAYING) prefer720(e.target);
          },
        },
      });
    });

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
    };
  }, [active?.externalId, activeIdx]);

  async function shareActive() {
    if (!active) return;
    const url = `${siteOrigin.replace(/\/$/, "")}/shorts/${active.publicId}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg(`Скопировано · ID ${active.publicId}`);
    } catch {
      setShareMsg(url);
    }
    window.setTimeout(() => setShareMsg(null), 2500);
  }

  async function submitReport() {
    if (!active) return;
    setReportBusy(true);
    try {
      const res = await fetch("/api/shorts/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicId: active.publicId,
          reason: reportReason.trim() || undefined,
        }),
      });
      if (res.ok) {
        setReportOpen(false);
        setReportReason("");
        setShareMsg(`Жалоба отправлена · ${active.publicId}`);
        window.setTimeout(() => setShareMsg(null), 2500);
      }
    } finally {
      setReportBusy(false);
    }
  }

  if (!items.length) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
        <p className="text-lg font-semibold text-[var(--fg)]">Пока нет роликов</p>
        <Link href="/catalog" className="btn btn-primary mt-6">
          В каталог
        </Link>
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div
        ref={scrollerRef}
        className="shorts-scroller h-[100dvh] snap-y snap-mandatory overflow-y-auto"
      >
        {items.map((item, idx) => {
          const isActive = idx === activeIdx;
          const cleanTitle = stripHashtags(item.title);
          return (
            <section
              key={item.publicId}
              data-idx={idx}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              className="relative flex h-[100dvh] w-full snap-start snap-always flex-col overflow-hidden bg-black"
            >
              <div className="relative min-h-0 flex-1">
                {isActive ? (
                  <iframe
                    key={item.externalId}
                    ref={iframeRef}
                    title={cleanTitle}
                    src={youtubeEmbedSrc(item.externalId, true)}
                    className="absolute inset-0 h-full w-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : item.thumbUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.thumbUrl}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover opacity-80"
                    loading="lazy"
                  />
                ) : (
                  <div className="absolute inset-0 bg-[var(--surface)]" />
                )}

                {/* Mask YouTube top chrome (title / CC / settings) */}
                <div
                  className="shorts-yt-mask-top pointer-events-auto absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-black via-black/85 to-transparent"
                  aria-hidden
                />
                {/* Mask YouTube bottom controls residual */}
                <div
                  className="shorts-yt-mask-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-14 bg-gradient-to-t from-black via-black/70 to-transparent"
                  aria-hidden
                />
              </div>

              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-8 pt-20">
                <div className="pointer-events-auto flex items-end justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {cleanTitle ? (
                      <p className="line-clamp-2 text-base font-semibold text-white">{cleanTitle}</p>
                    ) : null}
                    {item.animeSlug && item.animeTitle ? (
                      <Link
                        href={`/anime/${item.animeSlug}`}
                        className="mt-1 inline-block text-sm text-[var(--accent)] hover:underline"
                      >
                        {item.animeTitle}
                      </Link>
                    ) : null}
                    <p className="mt-1 text-xs text-white/45">ID {item.publicId}</p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    <button
                      type="button"
                      className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur hover:bg-white/20"
                      onClick={() => void shareActive()}
                    >
                      Поделиться
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white/80 backdrop-blur hover:bg-white/20"
                      onClick={() => setReportOpen(true)}
                    >
                      Жалоба
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
        {loadingMore ? (
          <p className="py-4 text-center text-xs text-[var(--muted)]">Загрузка…</p>
        ) : null}
      </div>

      {shareMsg ? (
        <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-lg bg-black/80 px-3 py-2 text-xs text-white">
          {shareMsg}
        </div>
      ) : null}

      {reportOpen && active ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--surface)] p-4 shadow-xl">
            <p className="text-sm font-semibold text-[var(--fg)]">Жалоба на шорт</p>
            <p className="mt-1 text-xs text-[var(--muted)]">ID: {active.publicId}</p>
            <textarea
              className="input mt-3 min-h-[88px] w-full text-sm"
              placeholder="Причина (необязательно)"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              maxLength={500}
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost text-sm"
                onClick={() => setReportOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn btn-primary text-sm"
                disabled={reportBusy}
                onClick={() => void submitReport()}
              >
                Отправить
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
