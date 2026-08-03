"use client";

import Hls from "hls.js";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  getPlayerProvider,
  getPlayerQuality,
  getPlayerVoice,
  isStreamProvider,
  setPlayerProvider,
  setPlayerQuality,
  setPlayerVoice,
} from "@/lib/player/prefs";
import {
  armMediaGestureUnlock,
  shouldPreferNativeHls,
} from "@/lib/player/apple";
import {
  applyPlayerVolume,
  getPlayerMuted,
  getPlayerVolume,
  setPlayerVolumePrefs,
} from "@/lib/player/volume";
import type { RoomHlsSource } from "@/lib/room/sources";

const DRIFT_SEC = 2.5;

const PROVIDER_ORDER = ["anilibria", "alloha", "collaps", "kodik"] as const;

const PROVIDER_LABEL: Record<string, string> = {
  anilibria: "AniLibria",
  alloha: "Alloha",
  collaps: "Collaps",
  kodik: "Kodik",
  animevost: "AnimeVost",
};

const HLS_FAST = {
  enableWorker: true,
  lowLatencyMode: false,
  backBufferLength: 30,
  maxBufferLength: 18,
  maxMaxBufferLength: 40,
  maxBufferSize: 40 * 1000 * 1000,
  maxBufferHole: 0.3,
  startFragPrefetch: true,
  testBandwidth: true,
  progressive: true,
  fragLoadingTimeOut: 12000,
  manifestLoadingTimeOut: 8000,
  levelLoadingTimeOut: 8000,
  abrEwmaDefaultEstimate: 1_500_000,
} as const;

function isProgressiveMp4(source: RoomHlsSource) {
  if (source.type === "mp4") return true;
  const path = source.hlsUrl.split("?")[0].toLowerCase();
  return path.includes(".mp4");
}

function voiceOf(s: RoomHlsSource) {
  return (s.voiceLabel || s.translation || "").trim();
}

function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function pickDefaultQuality(sources: RoomHlsSource[]) {
  if (!sources.length) return 0;

  const savedProvider = getPlayerProvider();
  const savedVoice = getPlayerVoice();

  // 1. Prefer saved provider when present; else AniLibria / chain order.
  let pool: RoomHlsSource[];
  if (savedProvider && sources.some((s) => s.provider === savedProvider)) {
    pool = sources.filter((s) => s.provider === savedProvider);
  } else {
    const ranked = [...sources].sort((a, b) => {
      const ai = PROVIDER_ORDER.indexOf(a.provider as (typeof PROVIDER_ORDER)[number]);
      const bi = PROVIDER_ORDER.indexOf(b.provider as (typeof PROVIDER_ORDER)[number]);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
    const top = ranked[0]?.provider;
    pool = top ? sources.filter((s) => s.provider === top) : sources;
  }

  // 2. Prefer saved озвучка among that provider’s dubs.
  if (savedVoice) {
    const withVoice = pool.filter((s) => voiceOf(s) === savedVoice);
    if (withVoice.length) pool = withVoice;
  }

  for (const q of [getPlayerQuality(), 1080, 720, 480].filter(
    (n): n is number => typeof n === "number" && n > 0,
  )) {
    const i = sources.findIndex((s) => pool.includes(s) && s.quality === q);
    if (i >= 0) return i;
  }
  const ranked = [...pool].sort((a, b) => (b.quality || 0) - (a.quality || 0));
  const first = ranked[0];
  return first ? sources.indexOf(first) : 0;
}

export type RoomPlayerHandle = {
  getCurrentTime: () => number;
};

function openingStopOf(opening?: RoomHlsSource["opening"]): number | null {
  const stop = opening?.stop;
  return typeof stop === "number" && stop > 0 ? stop : null;
}

export const RoomPlayer = forwardRef<
  RoomPlayerHandle,
  {
    sources: RoomHlsSource[];
    bridgeOk: boolean;
    remotePlaying: boolean;
    remoteTime: number;
    onSeek?: (time: number) => void;
  }
>(function RoomPlayer({ sources, bridgeOk, remotePlaying, remoteTime, onSeek }, ref) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const preferredDubRef = useRef<string | null>(getPlayerVoice());
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const volumeBeforeMute = useRef(getPlayerVolume() || 1);

  const [active, setActive] = useState(() => pickDefaultQuality(sources));
  const [error, setError] = useState<string | null>(null);
  const [buffering, setBuffering] = useState(true);
  const [showOp, setShowOp] = useState(false);
  const [menuOpen, setMenuOpen] = useState<"player" | "dub" | "quality" | null>(null);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(getPlayerVolume);
  const [muted, setMuted] = useState(getPlayerMuted);

  const source = sources[active] || null;
  const hasOpeningMeta = openingStopOf(source?.opening) != null;

  const providers = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of PROVIDER_ORDER) {
      if (sources.some((s) => s.provider === p) && !seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    for (const s of sources) {
      const p = s.provider || "src";
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    return out;
  }, [sources]);

  const activeProvider = source?.provider || providers[0] || "";
  const dubs = useMemo(() => {
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const s of sources) {
      if (s.provider !== activeProvider) continue;
      const v = voiceOf(s);
      if (!v || seen.has(v)) continue;
      seen.add(v);
      labels.push(v);
    }
    labels.sort((a, b) => {
      const ap = a.startsWith("JP") ? 0 : 1;
      const bp = b.startsWith("JP") ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return 0;
    });
    return labels;
  }, [sources, activeProvider]);

  const activeDub = source ? voiceOf(source) : dubs[0] || "";

  const qualities = useMemo(() => {
    return sources
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => {
        if (activeProvider && s.provider !== activeProvider) return false;
        if (dubs.length > 1) return voiceOf(s) === activeDub;
        return true;
      })
      .sort((a, b) => (b.s.quality || 0) - (a.s.quality || 0));
  }, [sources, activeProvider, activeDub, dubs.length]);

  useImperativeHandle(ref, () => ({
    getCurrentTime: () => videoRef.current?.currentTime || 0,
  }));

  const reportSeek = useCallback((time: number) => {
    onSeekRef.current?.(time);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      const next = Math.max(
        0,
        Math.min(video.duration || Number.POSITIVE_INFINITY, (video.currentTime || 0) + delta),
      );
      video.currentTime = next;
      setCurrent(next);
      reportSeek(next);
    },
    [reportSeek],
  );

  const skipOpening = useCallback(() => {
    const video = videoRef.current;
    const stop = openingStopOf(source?.opening);
    if (!video || stop == null) return;
    video.currentTime = stop;
    setCurrent(stop);
    setShowOp(false);
    reportSeek(stop);
  }, [source?.opening, reportSeek]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      video.volume = volumeBeforeMute.current || 1;
      setMuted(false);
      setVolume(video.volume);
      setPlayerVolumePrefs(video.volume, false);
    } else {
      volumeBeforeMute.current = video.volume || 1;
      video.muted = true;
      setMuted(true);
      setPlayerVolumePrefs(video.volume, true);
    }
  }, []);

  const switchTo = useCallback((idx: number) => {
    if (idx < 0 || idx >= sources.length) return;
    const next = sources[idx];
    const dub = next ? voiceOf(next) : "";
    if (dub) preferredDubRef.current = dub;
    if (next && typeof next.quality === "number" && next.quality > 0) {
      setPlayerQuality(next.quality);
    }
    setActive(idx);
  }, [sources]);

  const changeProvider = useCallback(
    (provider: string) => {
      if (!isStreamProvider(provider)) return;
      setPlayerProvider(provider);
      const preferDub = preferredDubRef.current || activeDub;
      const pool = sources
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.provider === provider);
      const withDub = preferDub
        ? pool.filter(({ s }) => voiceOf(s) === preferDub)
        : pool;
      const use = withDub.length ? withDub : pool;
      const preferred = getPlayerQuality();
      for (const q of [preferred, 1080, 720, 480].filter(
        (n): n is number => typeof n === "number" && n > 0,
      )) {
        const hit = use.find(({ s }) => s.quality === q);
        if (hit) {
          switchTo(hit.i);
          return;
        }
      }
      const ranked = [...use].sort((a, b) => (b.s.quality || 0) - (a.s.quality || 0));
      if (ranked[0]) switchTo(ranked[0].i);
    },
    [sources, activeDub, switchTo],
  );

  const changeDub = useCallback(
    (dub: string) => {
      preferredDubRef.current = dub;
      setPlayerVoice(dub);
      const pool = sources
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.provider === activeProvider && voiceOf(s) === dub);
      const preferred = getPlayerQuality();
      for (const q of [preferred, 1080, 720, 480].filter(
        (n): n is number => typeof n === "number" && n > 0,
      )) {
        const hit = pool.find(({ s }) => s.quality === q);
        if (hit) {
          switchTo(hit.i);
          return;
        }
      }
      const ranked = [...pool].sort((a, b) => (b.s.quality || 0) - (a.s.quality || 0));
      if (ranked[0]) switchTo(ranked[0].i);
    },
    [sources, activeProvider, switchTo],
  );

  // Re-apply localStorage provider/voice after mount (SSR has no storage).
  // Only switch when saved prefs disagree with the current source — keep quality picks.
  useEffect(() => {
    const savedProvider = getPlayerProvider();
    const savedVoice = getPlayerVoice();
    if (!savedProvider && !savedVoice) return;

    setActive((cur) => {
      const current = sources[cur];
      if (!current) return pickDefaultQuality(sources);

      const savedProvAvailable =
        !!savedProvider && sources.some((s) => s.provider === savedProvider);
      const providerOk = !savedProvAvailable || current.provider === savedProvider;

      const savedVoiceAvailable =
        !!savedVoice &&
        sources.some((s) => {
          if (savedProvAvailable && s.provider !== savedProvider) return false;
          if (!savedProvAvailable && s.provider !== current.provider) return false;
          return voiceOf(s) === savedVoice;
        });
      const voiceOk = !savedVoiceAvailable || voiceOf(current) === savedVoice;

      if (providerOk && voiceOk) return cur;
      return pickDefaultQuality(sources);
    });
  }, [sources]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source?.hlsUrl) return;

    setError(null);
    setBuffering(true);
    setShowOp(false);
    const resumeAt = video.currentTime || 0;
    applyPlayerVolume(video);
    setVolume(video.volume);
    setMuted(video.muted);
    if (video.volume > 0) volumeBeforeMute.current = video.volume;

    const onWaiting = () => {
      if (!video.paused) setBuffering(true);
    };
    const onPlaying = () => setBuffering(false);
    const onCanPlay = () => {
      if (!video.paused) setBuffering(false);
    };
    const onMeta = () => setDuration(video.duration || 0);
    const onVol = () => {
      setVolume(video.volume);
      setMuted(video.muted);
      setPlayerVolumePrefs(video.volume, video.muted);
      if (video.volume > 0 && !video.muted) volumeBeforeMute.current = video.volume;
    };
    const onProgress = () => {
      try {
        if (!video.buffered.length) return;
        setBuffered(video.buffered.end(video.buffered.length - 1));
      } catch {
        /* ignore */
      }
    };
    const onTime = () => {
      const t = video.currentTime || 0;
      setCurrent(t);
      const stop = openingStopOf(source.opening);
      if (stop == null) {
        setShowOp(false);
        return;
      }
      const start =
        typeof source.opening?.start === "number" && source.opening.start >= 0
          ? source.opening.start
          : 0;
      setShowOp(t >= start && t < stop - 1);
    };

    if (isProgressiveMp4(source) || shouldPreferNativeHls(video)) {
      video.src = source.hlsUrl;
      video.addEventListener(
        "loadedmetadata",
        () => {
          if (resumeAt > 0.5) video.currentTime = resumeAt;
          setBuffering(false);
          onMeta();
        },
        { once: true },
      );
    } else if (Hls.isSupported()) {
      if (hlsRef.current) {
        hlsRef.current.stopLoad();
        hlsRef.current.detachMedia();
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      const hls = new Hls({ ...HLS_FAST });
      hlsRef.current = hls;
      hls.loadSource(source.hlsUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (resumeAt > 0.5) video.currentTime = resumeAt;
        setBuffering(false);
        onMeta();
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        setBuffering(false);
        setError("Не удалось загрузить поток. Попробуй другое качество.");
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
      });
    } else {
      video.src = source.hlsUrl;
      setBuffering(false);
    }

    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("durationchange", onMeta);
    video.addEventListener("volumechange", onVol);
    video.addEventListener("progress", onProgress);

    return () => {
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("durationchange", onMeta);
      video.removeEventListener("volumechange", onVol);
      video.removeEventListener("progress", onProgress);
      video.pause();
      const hls = hlsRef.current;
      if (hls) {
        hls.stopLoad();
        hls.detachMedia();
        hls.destroy();
        hlsRef.current = null;
      }
      video.removeAttribute("src");
      video.load();
    };
  }, [source?.hlsUrl, source?.opening?.start, source?.opening?.stop]);

  const remotePlayingRef = useRef(remotePlaying);
  remotePlayingRef.current = remotePlaying;

  // Room sync: follow remote play/pause + seek on large drift
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source?.hlsUrl) return;

    const drift = Math.abs((video.currentTime || 0) - (remoteTime || 0));
    if (Number.isFinite(remoteTime) && remoteTime >= 0 && drift > DRIFT_SEC) {
      video.currentTime = remoteTime;
      setCurrent(remoteTime);
    }

    if (remotePlaying) {
      if (video.paused) void video.play().catch(() => undefined);
    } else if (!video.paused) {
      video.pause();
    }
  }, [remotePlaying, remoteTime, source?.hlsUrl]);

  // Safari/iOS: unlock audio on first gesture so room sync play() can start.
  useEffect(() => {
    return armMediaGestureUnlock(() => videoRef.current, {
      shouldStayPaused: () => !remotePlayingRef.current,
    });
  }, []);

  function seekFromClientX(clientX: number, el: HTMLElement) {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = ratio * duration;
    video.currentTime = next;
    setCurrent(next);
  }

  function onSeekPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX, el);
    const move = (ev: PointerEvent) => seekFromClientX(ev.clientX, el);
    const up = () => {
      el.releasePointerCapture(e.pointerId);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const video = videoRef.current;
      if (video) reportSeek(video.currentTime || 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  if (!sources.length) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-xl border border-[#ffffff12] bg-[#0e0e0e] px-4 text-center text-sm text-[var(--muted)]">
        {bridgeOk
          ? "Нет нативного потока для комнаты (iframe-источники отключены для синка)."
          : "Сервис видео временно недоступен"}
      </div>
    );
  }

  const showProviders = providers.length > 1;
  const showProviderChip = providers.length >= 1;
  const showDubs = dubs.length > 1;
  const showDubChip = dubs.length >= 1;
  const showQualities = qualities.length > 1;
  const showQualityChip = qualities.length >= 1;
  const qualityLabel = source?.quality
    ? `${source.quality}p`
    : source?.label || "—";
  const progressPct = duration > 0 ? (current / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;

  const toggleMenu = (id: "player" | "dub" | "quality") => {
    setMenuOpen((cur) => (cur === id ? null : id));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-[#ffffff12] bg-black">
      <div className="relative aspect-video bg-black">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-contain"
          playsInline
          preload="auto"
        />
        {buffering ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
            <span className="cm-spinner" />
          </div>
        ) : null}
        {showOp && hasOpeningMeta ? (
          <button
            type="button"
            className="cm-skip cm-skip-op"
            style={{ bottom: 14 }}
            onClick={skipOpening}
            title="Пропустить Опенинг"
          >
            Пропустить Опенинг
          </button>
        ) : null}
        {error ? (
          <div className="absolute inset-x-0 bottom-0 bg-black/75 px-3 py-2 text-center text-xs text-[var(--danger)]">
            {error}
          </div>
        ) : null}
      </div>

      <div className="space-y-2 border-t border-[#ffffff10] bg-[#0c0c0c] px-3 py-2">
        <div className="cm-seek" onPointerDown={onSeekPointerDown} role="slider" aria-label="Перемотка" aria-valuenow={Math.floor(current)} aria-valuemin={0} aria-valuemax={Math.floor(duration || 0)}>
          <div className="cm-seek-buf" style={{ width: `${bufferedPct}%` }} />
          <div className="cm-seek-fill" style={{ width: `${progressPct}%` }} />
          <div className="cm-seek-thumb" style={{ left: `${progressPct}%` }} />
        </div>
        <div className="cm-bar">
          <div className="cm-bar-left">
            <button
              type="button"
              className="cm-icon !text-xs !font-semibold tracking-tight"
              onClick={() => seekBy(-10)}
              title="−10 с"
              aria-label="Назад 10 секунд"
            >
              −10
            </button>
            <button
              type="button"
              className="cm-icon !text-xs !font-semibold tracking-tight"
              onClick={() => seekBy(10)}
              title="+10 с"
              aria-label="Вперёд 10 секунд"
            >
              +10
            </button>
            <span className="cm-time">
              {formatTime(current)}
              <span className="cm-time-sep">/</span>
              {formatTime(duration)}
            </span>
          </div>
          <div className="cm-bar-right">
            <div className="cm-vol">
              <button type="button" className="cm-icon" onClick={toggleMute} aria-label="Звук">
                {muted || volume === 0 ? <MuteIcon /> : <VolIcon />}
              </button>
              <input
                className="cm-vol-range"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  const video = videoRef.current;
                  if (!video) return;
                  video.volume = v;
                  video.muted = v === 0;
                  setVolume(v);
                  setMuted(v === 0);
                  if (v > 0) volumeBeforeMute.current = v;
                  setPlayerVolumePrefs(v, v === 0);
                }}
                aria-label="Громкость"
              />
            </div>
          </div>
        </div>
      </div>

      {showProviderChip || showDubChip || showQualityChip ? (
        <div className="cm-sels justify-start border-t border-[#ffffff10] bg-[#0c0c0c] px-3 py-2">
          {showProviderChip ? (
            <div className="cm-quality">
              {showProviders ? (
                <button
                  type="button"
                  className="cm-q-btn"
                  onClick={() => toggleMenu("player")}
                  aria-expanded={menuOpen === "player"}
                  title="Плеер"
                >
                  <span className="cm-q-caption">Плеер</span>
                  <span className="cm-q-value">
                    {PROVIDER_LABEL[activeProvider] || activeProvider}
                  </span>
                </button>
              ) : (
                <span className="cm-q-btn" title="Плеер" aria-disabled="true">
                  <span className="cm-q-caption">Плеер</span>
                  <span className="cm-q-value">
                    {PROVIDER_LABEL[activeProvider] || activeProvider}
                  </span>
                </span>
              )}
              {showProviders && menuOpen === "player" ? (
                <div className="cm-q-menu cm-q-menu-wide cm-q-menu-down" role="menu">
                  <p className="cm-q-heading">Плеер</p>
                  {providers.map((p) => {
                    const on = p === activeProvider;
                    return (
                      <button
                        key={p}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={`cm-q-item ${on ? "is-on" : ""}`}
                        onClick={() => {
                          changeProvider(p);
                          setMenuOpen(null);
                        }}
                      >
                        <span>{PROVIDER_LABEL[p] || p}</span>
                        {on ? <span className="cm-q-check">✓</span> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {showDubChip ? (
            <div className="cm-quality">
              {showDubs ? (
                <button
                  type="button"
                  className="cm-q-btn"
                  onClick={() => toggleMenu("dub")}
                  aria-expanded={menuOpen === "dub"}
                  title="Озвучка"
                >
                  <span className="cm-q-caption">Озвучка</span>
                  <span className="cm-q-value">{activeDub || "—"}</span>
                </button>
              ) : (
                <span className="cm-q-btn" title="Озвучка" aria-disabled="true">
                  <span className="cm-q-caption">Озвучка</span>
                  <span className="cm-q-value">{activeDub || dubs[0] || "—"}</span>
                </span>
              )}
              {showDubs && menuOpen === "dub" ? (
                <div className="cm-q-menu cm-q-menu-wide cm-q-menu-down" role="menu">
                  <p className="cm-q-heading">Озвучка</p>
                  {dubs.map((d) => {
                    const on = d === activeDub;
                    return (
                      <button
                        key={d}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={`cm-q-item ${on ? "is-on" : ""}`}
                        onClick={() => {
                          changeDub(d);
                          setMenuOpen(null);
                        }}
                      >
                        <span>{d}</span>
                        {on ? <span className="cm-q-check">✓</span> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {showQualityChip ? (
            <div className="cm-quality">
              {showQualities ? (
                <button
                  type="button"
                  className="cm-q-btn"
                  onClick={() => toggleMenu("quality")}
                  aria-expanded={menuOpen === "quality"}
                  title="Качество"
                >
                  <span className="cm-q-caption">Качество</span>
                  <span className="cm-q-value">{qualityLabel}</span>
                </button>
              ) : (
                <span className="cm-q-btn" title="Качество" aria-disabled="true">
                  <span className="cm-q-caption">Качество</span>
                  <span className="cm-q-value">{qualityLabel}</span>
                </span>
              )}
              {showQualities && menuOpen === "quality" ? (
                <div className="cm-q-menu cm-q-menu-down" role="menu">
                  <p className="cm-q-heading">Качество</p>
                  {qualities.map(({ s, i }) => {
                    const on = i === active;
                    return (
                      <button
                        key={s.hlsUrl}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={`cm-q-item ${on ? "is-on" : ""}`}
                        onClick={() => {
                          switchTo(i);
                          setMenuOpen(null);
                        }}
                      >
                        <span>{s.quality ? `${s.quality}p` : s.label}</span>
                        {on ? <span className="cm-q-check">✓</span> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

function VolIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M4 10v4h3l4 4V6L7 10H4zm11.5 2a3.5 3.5 0 0 0-1.8-3.05v6.1A3.5 3.5 0 0 0 15.5 12zM13.7 4.07v2.06A6.5 6.5 0 0 1 18.5 12a6.5 6.5 0 0 1-4.8 5.87v2.06A8.5 8.5 0 0 0 20.5 12a8.5 8.5 0 0 0-6.8-7.93z" />
    </svg>
  );
}

function MuteIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M4 10v4h3l4 4V6L7 10H4zm12.7-2.3 1.4 1.4-2.3 2.3 2.3 2.3-1.4 1.4-2.3-2.3-2.3 2.3-1.4-1.4 2.3-2.3-2.3-2.3 1.4-1.4 2.3 2.3 2.3-2.3z" />
    </svg>
  );
}
