"use client";

import Hls from "hls.js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { upsertGuestProgress } from "@/lib/guest/storage";
import { ResumeWatchPrompt } from "@/components/resume-watch-prompt";
import {
  dismissResumeOffer,
  findGuestProgressForAnime,
  isResumeDismissed,
  pickResumeOffer,
  resumeFingerprint,
  setPendingResume,
  shouldOfferResume,
  takePendingResume,
  type ResumeOffer,
} from "@/lib/watch/resume";
import {
  clearRestoreFullscreenNav,
  isPlayerFullscreenActive,
  markInPlayerNextEpisodeNav,
  peekRestoreFullscreenNav,
  takeSkipResumeNav,
} from "@/lib/watch/player-nav";
import { diagnosePlayerEmpty } from "@/lib/player/diagnostics";
import {
  getAutoSkipOpening,
  getAutoSkipEnding,
  getCinemaModePref,
  getPlaybackRate,
  getPlayerProvider,
  getPlayerQuality,
  getPlayerVoice,
  getSubtitleFontSize,
  getSubtitlesEnabled,
  PLAYBACK_RATES,
  setAutoSkipOpening,
  setCinemaModePref,
  setPlaybackRatePref,
  setPlayerProvider,
  setPlayerQuality,
  setPlayerVoice,
  setSubtitleFontSize,
  setSubtitlesEnabled,
  SUBTITLE_FONT_SCALE,
  SUBTITLE_FONT_SIZES,
  type PlaybackRate,
  type SubtitleFontSize,
} from "@/lib/player/prefs";
import {
  canUseAirPlay,
  castMediaUrl,
  isChromecastLikelyAvailable,
  loadCastSdk,
  showAirPlayPicker,
  subscribeAirPlayAvailability,
} from "@/lib/player/cast";
import {
  cleanupOfflineQueue,
  downloadEpisodeOffline,
  isInstalledPwa,
  isMobileViewport,
  readOfflineMeta,
  removeEpisodeOffline,
} from "@/lib/player/pwa-offline";
import {
  WatchStampModal,
  type WatchStampPayload,
} from "@/components/watch-stamp";
import { SourceCompareBar } from "@/components/source-compare-bar";
import { SourceTrustBadge } from "@/components/source-trust-badge";
import type { ProviderTrust } from "@/lib/watch/source-trust-shared";
import {
  applyNativeSubtitleTrack,
  armMediaGestureUnlock,
  enterMediaFullscreen,
  listNativeSubtitleTracks,
  shouldPreferNativeHls,
  subscribeFullscreenChange,
  toggleMediaFullscreen,
} from "@/lib/player/apple";
import {
  bindHlsRecovery,
  destroyHls,
  HLS_FAST,
  withCacheBust,
  type HlsRecovery,
} from "@/lib/player/hls";
import {
  applyPlayerVolume,
  getPlayerMuted,
  getPlayerVolume,
  setPlayerVolumePrefs,
} from "@/lib/player/volume";
import { resolveClientIsHost } from "@/lib/room/host";
import { useRoomSync, type RoomSyncPayload } from "@/lib/room/use-room-sync";
import type { StreamProvider } from "@/lib/anicli/client";
import {
  mergeSelectableEpisodesTotal,
  mergeWatchSources,
  sameWatchSource,
  type WatchResolveQuery,
  type WatchSource,
} from "@/lib/watch/sources";
import {
  getResolveClientCached,
  setResolveClientCached,
} from "@/lib/watch/resolve-client-cache";
import {
  DEFAULT_PLAYER_KEYBINDS,
  keybindMatches,
  parsePlayerKeybinds,
  type PlayerKeybinds,
} from "@/lib/player/keybinds";
import {
  isIframe,
  pickBestInPool,
  pickDefaultSource,
  voiceOf,
} from "@/lib/watch/pick-source";
import { useDesktopDiscordPresence } from "@/lib/desktop/use-desktop-presence";

import { posterSrc } from "@/lib/media";
export type { WatchSource };

const PROVIDER_LABEL: Record<StreamProvider, string> = {
  anilibria: "AniLibria",
  alloha: "Alloha",
  collaps: "Collaps",
  kodik: "Kodik",
  animevost: "AnimeVost",
};

const PROVIDER_ORDER: StreamProvider[] = [
  "anilibria",
  "kodik",
  "alloha",
];

const PROVIDER_ORDER_V2: StreamProvider[] = [
  "anilibria",
  "alloha",
  "kodik",
];

/** Providers shown on the not-found empty state (never AnimeVost). */
const EMPTY_STATE_PROVIDERS: StreamProvider[] = [
  "anilibria",
  "kodik",
  "alloha",
];

function formatPlaybackRate(rate: number) {
  return `${rate}×`;
}

function canUsePictureInPicture(video?: HTMLVideoElement | null) {
  if (typeof document === "undefined") return false;
  if (!("pictureInPictureEnabled" in document) || !document.pictureInPictureEnabled) {
    return false;
  }
  if (video) {
    if (typeof video.requestPictureInPicture !== "function") return false;
    if (video.disablePictureInPicture) return false;
  }
  return true;
}

async function exitPictureInPictureIfOwned(video: HTMLVideoElement | null) {
  try {
    if (
      video &&
      typeof document !== "undefined" &&
      document.pictureInPictureElement === video
    ) {
      await document.exitPictureInPicture();
    }
  } catch {
    /* ignore */
  }
}

function isProgressiveMp4(source: WatchSource) {
  if (source.type === "mp4") return true;
  const path = source.hlsUrl.split("?")[0].toLowerCase();
  return path.includes(".mp4");
}

/** Height from an hls.js level (playlist may omit height; fall back to width/bitrate). */
function hlsLevelHeight(level: {
  height?: number;
  width?: number;
  bitrate?: number;
}): number {
  if (level.height && level.height > 0) return level.height;
  if (level.width && level.width > 0) {
    // 16:9 approximation when only width is declared.
    return Math.round((level.width * 9) / 16);
  }
  const br = level.bitrate || 0;
  if (br >= 4_500_000) return 1080;
  if (br >= 2_000_000) return 720;
  if (br >= 800_000) return 480;
  if (br > 0) return 360;
  return 0;
}

function snapQualityHeight(height: number): number {
  if (height >= 1000) return 1080;
  if (height >= 700) return 720;
  if (height >= 450) return 480;
  if (height >= 300) return 360;
  return height;
}

function uniqueProviders(sources: WatchSource[], order: StreamProvider[] = PROVIDER_ORDER): StreamProvider[] {
  const seen = new Set<StreamProvider>();
  const out: StreamProvider[] = [];
  for (const p of order) {
    if (sources.some((s) => s.provider === p) && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  for (const s of sources) {
    if (!seen.has(s.provider)) {
      seen.add(s.provider);
      out.push(s.provider);
    }
  }
  return out;
}

function uniqueDubs(sources: WatchSource[], provider: StreamProvider): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const s of sources) {
    if (s.provider !== provider) continue;
    const v = voiceOf(s);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    labels.push(v);
  }
  // Surface Japanese+subs near the top of «Озвучка».
  labels.sort((a, b) => {
    const ap = a.startsWith("JP") ? 0 : 1;
    const bp = b.startsWith("JP") ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return 0;
  });
  return labels;
}

function findSourceIndex(
  sources: WatchSource[],
  provider: StreamProvider,
  dub: string,
  preferQuality?: number,
) {
  const pool = sources
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => {
      if (s.provider !== provider) return false;
      const v = voiceOf(s);
      if (dub) return v === dub;
      return true;
    });
  if (!pool.length) {
    const byProv = sources
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.provider === provider);
    return pickBestInPool(byProv.length ? byProv : sources.map((s, i) => ({ s, i })));
  }
  const q = preferQuality ?? getPlayerQuality() ?? undefined;
  if (q) {
    const hit = pool.find(({ s }) => s.quality === q && !isIframe(s));
    if (hit) return hit.i;
  }
  return pickBestInPool(pool, q);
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

/** Parse ?t=90, #t=90, #t=1m30s from location. */
function parseDeepLinkTime(): number | null {
  if (typeof window === "undefined") return null;
  const raw =
    new URLSearchParams(window.location.search).get("t") ||
    (() => {
      const hash = window.location.hash.replace(/^#/, "");
      const m = hash.match(/^t=(.+)$/i);
      return m?.[1] || null;
    })();
  if (!raw) return null;
  const compact = raw.trim();
  const hm = compact.match(/^(\d+)h(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (hm) {
    const h = Number(hm[1]) || 0;
    const m = Number(hm[2]) || 0;
    const s = Number(hm[3]) || 0;
    return h * 3600 + m * 60 + s;
  }
  const ms = compact.match(/^(\d+)m(?:(\d+)s?)?$/i);
  if (ms) {
    const m = Number(ms[1]) || 0;
    const s = Number(ms[2]) || 0;
    return m * 60 + s;
  }
  const n = Number(compact);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** AniLibria-style OP end; null when no real marker. */
function openingStopOf(opening?: WatchSource["opening"]): number | null {
  const stop = opening?.stop;
  return typeof stop === "number" && stop > 0 ? stop : null;
}

function inOpeningRange(
  t: number,
  opening: WatchSource["opening"] | undefined,
  _duration: number,
  crowdOpeningEnd?: number | null,
): boolean {
  const metaStop = openingStopOf(opening) ?? (crowdOpeningEnd && crowdOpeningEnd > 0 ? crowdOpeningEnd : null);
  if (metaStop == null) return false;
  const start =
    typeof opening?.start === "number" && opening.start >= 0 ? opening.start : 0;
  return t >= start && t < metaStop - 1;
}

/** How many seconds before the end «Следующая серия» appears in the control bar. */
function nextEpisodeLeadSeconds(duration: number): number {
  if (!(duration > 0) || !Number.isFinite(duration)) return 0;
  const sevenMin = 7 * 60;
  if (duration >= 10 * 60) return sevenMin;
  // Short episodes: last ~25% or last 2 min (still visible before credits).
  return Math.min(2 * 60, Math.max(duration * 0.25, 45));
}

function shouldShowNextEpisodeControl(
  currentTime: number,
  duration: number,
  hasNext: boolean,
): boolean {
  if (!hasNext || !(duration > 0) || !Number.isFinite(currentTime)) return false;
  return currentTime >= duration - nextEpisodeLeadSeconds(duration);
}

type SubtitleTrackOption = { id: number; label: string };

export function WatchPlayer({
  shikimoriId,
  slug,
  title,
  poster,
  episode,
  episodesTotal: episodesTotalProp,
  episodeLimit,
  sources: sourcesProp,
  bridgeOk,
  roomCode,
  resolveQuery,
  providerOrderV2 = false,
  pathPrefix = "/watch",
  preferNativeSources = false,
}: {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
  episode: number;
  episodesTotal: number;
  /** Confirmed aired ceiling; provider metadata may contain a planned total. */
  episodeLimit?: number;
  sources: WatchSource[];
  bridgeOk: boolean;
  roomCode?: string;
  /** When set, client merges other providers via /api/watch/resolve (non-blocking SSR). */
  resolveQuery?: WatchResolveQuery;
  /** A/B: Kodik-first provider chain when true. */
  providerOrderV2?: boolean;
  /** Base path for episode navigation (`/watch` or `/tv`). */
  pathPrefix?: "/watch" | "/tv";
  /** TV: prefer HLS/MP4 over iframe embeds when picking default source. */
  preferNativeSources?: boolean;
}) {
  const router = useRouter();
  const providerOrder = providerOrderV2 ? PROVIDER_ORDER_V2 : PROVIDER_ORDER;
  const pickSourceOptions = useMemo(
    () => ({ preferNative: preferNativeSources }),
    [preferNativeSources],
  );
  const shellRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const compareVideoRef = useRef<HTMLVideoElement | null>(null);
  const compareHlsRef = useRef<Hls | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hlsRecoveryRef = useRef<HlsRecovery | null>(null);
  // Wait for room state before autoplay when joined via ?room=
  const userPausedRef = useRef(Boolean(roomCode));
  const holdForResumeRef = useRef(false);
  const seekResumeRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const volumeBeforeMute = useRef(getPlayerVolume() || 1);
  const menuOpenRef = useRef(false);
  const preferredDubRef = useRef<string | null>(getPlayerVoice());
  const roomGuestRef = useRef(false);
  const autoNextArmedRef = useRef(true);
  const activeRef = useRef(0);
  const episodeRef = useRef(episode);
  const episodesTotalRef = useRef(episodesTotalProp);
  const slugRef = useRef(slug);
  const roomCodeRef = useRef(roomCode);
  const refreshingStreamRef = useRef(false);
  const mediaGenerationRef = useRef(0);
  const hardReloadUrlRef = useRef<string | null>(null);
  const streamRefreshAttemptsRef = useRef(0);
  /** Fires once per episode when playback passes ~75%. */
  const nextEpPrefetchDoneRef = useRef(false);
  const autoSkipDoneRef = useRef(false);
  const autoSkipEdDoneRef = useRef(false);
  const deepLinkSeekRef = useRef<number | null>(null);
  const keybindsRef = useRef<PlayerKeybinds>(DEFAULT_PLAYER_KEYBINDS);

  useEffect(() => {
    try {
      const cached = localStorage.getItem("chm_player_keybinds");
      if (cached) {
        keybindsRef.current = parsePlayerKeybinds(cached);
      }
    } catch {
      /* ignore */
    }
    void fetch("/api/settings/player-keybinds")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { keybinds?: PlayerKeybinds } | null) => {
        if (data?.keybinds) {
          keybindsRef.current = data.keybinds;
          try {
            localStorage.setItem("chm_player_keybinds", JSON.stringify(data.keybinds));
          } catch {
            /* ignore */
          }
        }
      })
      .catch(() => undefined);
  }, []);

  const [spoilerSafe, setSpoilerSafe] = useState(false);
  const [spoilerBlockPct, setSpoilerBlockPct] = useState(8);
  const [diagMoreOpen, setDiagMoreOpen] = useState(false);
  const spoilerSafeRef = useRef(false);
  const spoilerBlockPctRef = useRef(8);
  useEffect(() => {
    spoilerSafeRef.current = spoilerSafe;
    spoilerBlockPctRef.current = spoilerBlockPct;
  });

  useEffect(() => {
    void fetch("/api/settings/prefs")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: { spoilerSafeMode?: boolean; spoilerBlockEndPct?: number } | null) => {
          if (!data) return;
          setSpoilerSafe(Boolean(data.spoilerSafeMode));
          if (typeof data.spoilerBlockEndPct === "number") {
            setSpoilerBlockPct(data.spoilerBlockEndPct);
          }
        },
      )
      .catch(() => undefined);
  }, []);

  const [sources, setSources] = useState(sourcesProp);
  const [episodesTotal, setEpisodesTotal] = useState(episodesTotalProp);
  const [active, setActive] = useState(() => pickDefaultSource(sourcesProp, providerOrder, pickSourceOptions));
  const [compareMode, setCompareMode] = useState(false);
  const [compareBIndex, setCompareBIndex] = useState<number | null>(null);
  const [compareAudioFocus, setCompareAudioFocus] = useState<"a" | "b">("a");
  const [trustByProvider, setTrustByProvider] = useState<Map<string, ProviderTrust>>(
    () => new Map(),
  );

  useEffect(() => {
    const ac = new AbortController();
    void fetch("/api/watch/source-trust", { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { providers?: ProviderTrust[] } | null) => {
        if (!data?.providers?.length) return;
        setTrustByProvider(new Map(data.providers.map((p) => [p.provider, p])));
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [buffering, setBufferingState] = useState(true);
  const bufferingRef = useRef(true);
  const bufferShowTimerRef = useRef<number | null>(null);
  const setBuffering = useCallback((v: boolean) => {
    bufferingRef.current = v;
    setBufferingState(v);
  }, []);
  const [paused, setPaused] = useState(true);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  /** Bumps Discord Presence timestamps after seek / play. */
  const [presenceTick, setPresenceTick] = useState(0);
  const bumpPresenceTick = useCallback(() => {
    setPresenceTick((n) => n + 1);
  }, []);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(getPlayerVolume);
  const [muted, setMuted] = useState(getPlayerMuted);
  const [uiVisible, setUiVisible] = useState(true);
  const [menuOpen, setMenuOpen] = useState<
    "player" | "dub" | "quality" | "subs" | "speed" | null
  >(null);
  const [epPickerOpen, setEpPickerOpen] = useState(false);
  const [epMenuPos, setEpMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const epTriggerRef = useRef<HTMLButtonElement | null>(null);
  const epMenuRef = useRef<HTMLDivElement | null>(null);
  const [showOp, setShowOp] = useState(false);
  const [showEd, setShowEd] = useState(false);
  /** End-of-episode card with optional «Следующая серия» (auto-next still runs). */
  const [showEndedCard, setShowEndedCard] = useState(false);
  const [crowdOpeningEnd, setCrowdOpeningEnd] = useState<number | null>(null);
  const [crowdEndingStart, setCrowdEndingStart] = useState<number | null>(null);
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const [isFs, setIsFs] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackOption[]>([]);
  const [subtitleTrack, setSubtitleTrack] = useState(-1);
  const [subsEnabled, setSubsEnabled] = useState(true);
  const [subsFont, setSubsFont] = useState<SubtitleFontSize>("md");
  const [hotkeysHelpOpen, setHotkeysHelpOpen] = useState(false);
  const [castSupported, setCastSupported] = useState(false);
  const [airplayAvailable, setAirplayAvailable] = useState(false);
  const [castBusy, setCastBusy] = useState(false);
  const [castHint, setCastHint] = useState<string | null>(null);
  const [showDownloadCta, setShowDownloadCta] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadHint, setDownloadHint] = useState<string | null>(null);
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [providersLoading, setProvidersLoading] = useState(Boolean(resolveQuery && bridgeOk));
  const [resolveNonce, setResolveNonce] = useState(0);
  const [emptyPreferProvider, setEmptyPreferProvider] = useState<StreamProvider | null>(
    null,
  );
  const preferProviderRef = useRef<StreamProvider | null>(null);
  /** Full multi-provider resolve (empty retry / explicit AniLibria) — ignore SSR skip. */
  const forceFullResolveRef = useRef(false);
  /** HLS adaptive levels for the active master playlist (empty when single-bitrate). */
  const [hlsLevels, setHlsLevels] = useState<{ id: number; height: number }[]>([]);
  const [hlsLevelId, setHlsLevelId] = useState(-1);
  const [roomIsHost, setRoomIsHost] = useState(false);
  const [roomPinWarning, setRoomPinWarning] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [autoSkipOpening, setAutoSkipOpeningState] = useState(false);
  const [resumeOffer, setResumeOffer] = useState<ResumeOffer | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  /** Narrow viewport (≤640px) — clean frame + settings sheet; desktop chrome unchanged. */
  const [narrowPlayer, setNarrowPlayer] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const mobileSettingsOpenRef = useRef(false);
  const narrowPlayerRef = useRef(false);
  const [mediaReloadNonce, setMediaReloadNonce] = useState(0);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [stampOpen, setStampOpen] = useState(false);
  const [stampPayload, setStampPayload] = useState<WatchStampPayload | null>(null);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(getPlaybackRate);
  const [pipActive, setPipActive] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const cinemaModeRef = useRef(false);
  const playbackRateRef = useRef<PlaybackRate>(getPlaybackRate());
  const openWatchStampRef = useRef<(seconds?: number) => void>(() => undefined);
  const inviteCopyTimer = useRef<number | null>(null);
  const linkCopyTimer = useRef<number | null>(null);
  const roomIsHostRef = useRef(false);
  const epPickerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    activeRef.current = active;
    episodeRef.current = episode;
    episodesTotalRef.current = episodesTotal;
    slugRef.current = slug;
    roomCodeRef.current = roomCode;
    cinemaModeRef.current = cinemaMode;
    playbackRateRef.current = playbackRate;
    roomGuestRef.current = Boolean(roomCode) && !roomIsHost;
  });

  // Solo cinema preference (rooms override via host sync).
  useEffect(() => {
    if (roomCode) return;
    queueMicrotask(() => setCinemaMode(getCinemaModePref()));
  }, [roomCode]);

  // Subtitle prefs (local only).
  useEffect(() => {
    queueMicrotask(() => {
      setSubsEnabled(getSubtitlesEnabled());
      setSubsFont(getSubtitleFontSize());
    });
  }, []);

  useEffect(() => {
    const scale = SUBTITLE_FONT_SCALE[subsFont] || 1;
    const shell = shellRef.current;
    if (shell) shell.style.setProperty("--cm-cue-size", `${scale}`);
    const video = videoRef.current;
    if (video) video.style.setProperty("--cm-cue-size", `${scale}`);
  }, [subsFont, mediaReloadNonce]);

  useEffect(() => {
    queueMicrotask(() => {
      setPipSupported(canUsePictureInPicture());
      setCastSupported(isChromecastLikelyAvailable());
      setShowDownloadCta(isMobileViewport());
    });
    if (isChromecastLikelyAvailable()) {
      void loadCastSdk().then((ok) => {
        if (ok) setCastSupported(true);
      });
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setOfflineSaved(Boolean(readOfflineMeta(slug, episode)));
      setDownloadHint(null);
    });
  }, [slug, episode]);

  // Leave PiP when the watch player unmounts (navigate away).
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      void exitPictureInPictureIfOwned(video);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("cm-cinema-root", cinemaMode);
    document.body.classList.toggle("cm-cinema-body", cinemaMode);
    return () => {
      document.documentElement.classList.remove("cm-cinema-root");
      document.body.classList.remove("cm-cinema-body");
    };
  }, [cinemaMode]);

  const toggleCinema = useCallback(async () => {
    const next = !cinemaModeRef.current;
    setCinemaMode(next);
    if (!roomCode) {
      setCinemaModePref(next);
      return;
    }
    if (!roomIsHostRef.current) return;
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: roomCode,
        action: "cinema",
        cinemaMode: next,
      }),
    });
  }, [roomCode]);

  const openWatchStamp = useCallback(
    (seconds?: number) => {
      setStampPayload({
        title,
        episode,
        seconds: seconds ?? Math.floor(videoRef.current?.currentTime || 0),
        poster: poster || null,
        slug,
      });
      setStampOpen(true);
    },
    [title, episode, poster, slug],
  );
  useEffect(() => {
    openWatchStampRef.current = openWatchStamp;
  });

  // Reset progressive state when navigating to another episode/title.
  useEffect(() => {
    queueMicrotask(() => {
    setSources(sourcesProp);
    // Provisional SSR total only — resolve ordinals become source of truth.
    // Never floor to the URL episode when SSR already had a provider max.
    setEpisodesTotal(
      mergeSelectableEpisodesTotal({
        previous: episodesTotalProp,
        playable: sourcesProp.length > 0,
        requestedEpisode: episode,
        isOngoing: Boolean(episodeLimit && episodeLimit > 0),
      }),
    );
    setActive(pickDefaultSource(sourcesProp, providerOrder, pickSourceOptions));
    autoNextArmedRef.current = true;
    hardReloadUrlRef.current = null;
    streamRefreshAttemptsRef.current = 0;
    setMediaReloadNonce(0);
    setSubtitleTracks([]);
    setSubtitleTrack(-1);
    setHlsLevels([]);
    setHlsLevelId(-1);
    preferProviderRef.current = null;
    forceFullResolveRef.current = false;
    setEmptyPreferProvider(null);
    setProvidersLoading(Boolean(resolveQuery && bridgeOk));
    nextEpPrefetchDoneRef.current = false;
    autoSkipDoneRef.current = false;
    autoSkipEdDoneRef.current = false;
    setNextCountdown(null);
    setShowEndedCard(false);
    const deep = roomCode ? null : parseDeepLinkTime();
    deepLinkSeekRef.current = deep;
    if (deep != null && deep > 0) seekResumeRef.current = deep;
    });
  }, [
    sourcesProp,
    episodesTotalProp,
    episodeLimit,
    resolveQuery,
    bridgeOk,
    episode,
    slug,
    providerOrder,
    roomCode,
    pickSourceOptions,
  ]);

  useEffect(() => {
    if (!shikimoriId) {
      queueMicrotask(() => {
        setCrowdOpeningEnd(null);
        setCrowdEndingStart(null);
      });
      return;
    }
    const ac = new AbortController();
    void fetch(
      `/api/skip-marks?shikimoriId=${shikimoriId}&episode=${episode}`,
      { signal: ac.signal, cache: "no-store" },
    )
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { openingEnd?: number | null; endingStart?: number | null } | null) => {
        if (!data) return;
        setCrowdOpeningEnd(
          typeof data.openingEnd === "number" && data.openingEnd > 0
            ? data.openingEnd
            : null,
        );
        setCrowdEndingStart(
          typeof data.endingStart === "number" && data.endingStart > 0
            ? data.endingStart
            : null,
        );
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [shikimoriId, episode]);

  useEffect(() => {
    void cleanupOfflineQueue().catch(() => undefined);
  }, []);

  // Background multi-provider enrich — AniLibria keeps playing; menus gain extras when ready.
  // Also re-runs from the empty-state player switcher (resolveNonce / preferProvider).
  useEffect(() => {
    if (!resolveQuery?.title || !bridgeOk) {
      queueMicrotask(() => setProvidersLoading(false));
      return;
    }
    const ac = new AbortController();
    const preferred = preferProviderRef.current;
    const forceFull = forceFullResolveRef.current;
    forceFullResolveRef.current = false;
    const q = new URLSearchParams({
      title: resolveQuery.title,
      episode: String(resolveQuery.episode),
    });
    if (resolveQuery.titleEn) q.set("title_en", resolveQuery.titleEn);
    if (resolveQuery.shikimoriId != null && String(resolveQuery.shikimoriId)) {
      q.set("shikimori_id", String(resolveQuery.shikimoriId));
    }
    if (resolveQuery.anilibriaId != null && String(resolveQuery.anilibriaId)) {
      q.set("anilibria_id", String(resolveQuery.anilibriaId));
    }
    if (resolveQuery.kind) q.set("kind", String(resolveQuery.kind));
    if (resolveQuery.year != null && Number.isFinite(Number(resolveQuery.year))) {
      q.set("year", String(Math.trunc(Number(resolveQuery.year))));
    }
    // When user picks Kodik/Alloha, skip AniLibria search (faster). When they
    // pick AniLibria or force a full retry, never skip — empty-state must not
    // dead-end on secondaries-only because SSR set skipAnilibria.
    const skipAl = forceFull
      ? false
      : preferred != null
        ? preferred !== "anilibria"
        : Boolean(resolveQuery.skipAnilibria);
    if (skipAl) q.set("skip_anilibria", "true");
    // When user explicitly picks a provider, scope the bridge request to that
    // provider only. This gives a unique cache key (busting any stale all-Alloha
    // result) and makes the bridge search faster/more targeted.
    if (preferred) q.set("providers", preferred);

    // Skip sessionStorage cache when user explicitly picked a provider — we
    // must reach the bridge to check if that provider actually has this episode.
    const cachedResult = preferred ? null : getResolveClientCached(q) as {
      sources?: WatchSource[];
      episodes_available?: number[];
      episodes_total?: number;
      episodes_playable?: number | null;
    } | null;

    const applyResolveData = (data: {
      sources?: WatchSource[];
      episodes_available?: number[];
      episodes_total?: number;
      episodes_playable?: number | null;
    } | null) => {
      if (!data) return;
      const incoming = Array.isArray(data.sources) ? data.sources : [];
      if (incoming.length) {
        setSources((prev) => {
          const current = prev[activeRef.current] || prev[0] || null;
          const merged = mergeWatchSources(prev, incoming);
          const savedProvider = preferred || getPlayerProvider();
          const preferHit =
            !!savedProvider &&
            merged.some((s) => s.provider === savedProvider) &&
            (!current || current.provider !== savedProvider);
          queueMicrotask(() => {
            if (preferHit && savedProvider) {
              setPlayerProvider(savedProvider);
              setActive(
                findSourceIndex(
                  merged,
                  savedProvider,
                  preferredDubRef.current || "",
                  getPlayerQuality() ?? undefined,
                ),
              );
              return;
            }
            // If user explicitly requested a provider but it wasn't found after
            // re-resolve, notify them and reset the preferred provider so the
            // active provider button reverts to the actual playing source.
            if (preferred && !merged.some((s) => s.provider === preferred)) {
              const providerLabel = PROVIDER_LABEL[preferred] || preferred;
              setError(`${providerLabel} не доступен для этой серии`);
              preferProviderRef.current = null;
              setEmptyPreferProvider(null);
              const actualProvider = current?.provider;
              if (actualProvider) setPlayerProvider(actualProvider);
            }
            if (current) {
              const keep = merged.findIndex((s) => sameWatchSource(s, current));
              if (keep >= 0) {
                setActive(keep);
                return;
              }
            }
            setActive(pickDefaultSource(merged, providerOrder, pickSourceOptions));
          });
          return merged;
        });
      }
      // Ceiling = max playable provider episode (ordinals / declared / current
      // playable). Never inflate with Shikimori aired; never keep URL-ep floor
      // when Kodik/AL listed more.
      setEpisodesTotal((prev) =>
        mergeSelectableEpisodesTotal({
          previous: prev,
          availableOrdinals: Array.isArray(data.episodes_available)
            ? data.episodes_available
            : [],
          declared:
            typeof data.episodes_total === "number" ? data.episodes_total : null,
          providerPlayable:
            typeof data.episodes_playable === "number"
              ? data.episodes_playable
              : null,
          playable: incoming.length > 0,
          requestedEpisode: episode,
          isOngoing: Boolean(episodeLimit && episodeLimit > 0),
        }),
      );
    };

    if (cachedResult) {
      // Instant hydration from cache — no network round-trip needed.
      applyResolveData(cachedResult);
      setProvidersLoading(false);
      return () => ac.abort();
    }

    setProvidersLoading(true);
    void fetch(`/api/watch/resolve?${q.toString()}`, {
      signal: ac.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          sources?: WatchSource[];
          episodes_available?: number[];
          episodes_total?: number;
          episodes_playable?: number | null;
        };
      })
      .then((data) => {
        if (!data || ac.signal.aborted) return;
        // Store in client cache so next visit (or back-navigation) is instant.
        setResolveClientCached(q, data);
        applyResolveData(data);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
      })
      .finally(() => {
        if (!ac.signal.aborted) setProvidersLoading(false);
      });

    return () => ac.abort();
    // Intentionally keyed on resolve fields + nonce (empty-state retry), not `active`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bridgeOk,
    resolveQuery?.title,
    resolveQuery?.titleEn,
    resolveQuery?.episode,
    resolveQuery?.shikimoriId,
    resolveQuery?.anilibriaId,
    resolveQuery?.kind,
    resolveQuery?.year,
    resolveQuery?.skipAnilibria,
    episodeLimit,
    episode,
    slug,
    resolveNonce,
  ]);

  const retryResolve = useCallback(
    (provider?: StreamProvider) => {
      if (!resolveQuery?.title || !bridgeOk) return;
      if (provider) {
        preferProviderRef.current = provider;
        setEmptyPreferProvider(provider);
        setPlayerProvider(provider);
        // Explicit AniLibria must not inherit SSR skip_anilibria.
        forceFullResolveRef.current = provider === "anilibria";
      } else {
        preferProviderRef.current = null;
        setEmptyPreferProvider(null);
        forceFullResolveRef.current = true;
      }
      setProvidersLoading(true);
      setResolveNonce((n) => n + 1);
    },
    [resolveQuery?.title, bridgeOk],
  );

  const source = sources[active] || null;
  const iframeMode = Boolean(source && isIframe(source));

  useDesktopDiscordPresence({
    title,
    slug,
    episode,
    poster,
    // iframe: no reliable pause events — show while a source is loaded on watch.
    playing: Boolean(source) && (iframeMode || !paused),
    currentSec: current,
    durationSec: duration,
    refreshToken: `${slug}:${episode}:${presenceTick}`,
  });

  const loadedProviders = useMemo(() => uniqueProviders(sources, providerOrder), [sources, providerOrder]);
  /** Always list switchable providers when resolve is possible — not only loaded ones. */
  const providers = useMemo(() => {
    if (!bridgeOk || !resolveQuery?.title) return loadedProviders;
    const seen = new Set<StreamProvider>();
    const out: StreamProvider[] = [];
    for (const p of EMPTY_STATE_PROVIDERS) {
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    for (const p of loadedProviders) {
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    if (preferNativeSources && sources.length) {
      return [...out].sort((a, b) => {
        const an = sources.some((s) => s.provider === a && !isIframe(s)) ? 0 : 1;
        const bn = sources.some((s) => s.provider === b && !isIframe(s)) ? 0 : 1;
        return an - bn;
      });
    }
    return out;
  }, [bridgeOk, resolveQuery?.title, loadedProviders, preferNativeSources, sources]);
  const activeProvider = source?.provider || loadedProviders[0] || "anilibria";
  const dubs = useMemo(
    () => uniqueDubs(sources, activeProvider),
    [sources, activeProvider],
  );
  const activeDub = source ? voiceOf(source) : dubs[0] || "";
  const qualityOptions = useMemo(() => {
    return sources
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => {
        if (s.provider !== activeProvider) return false;
        if (isIframe(s)) return false;
        if (dubs.length <= 1) return true;
        return voiceOf(s) === activeDub;
      })
      .sort((a, b) => (b.s.quality || 0) - (a.s.quality || 0));
  }, [sources, activeProvider, activeDub, dubs.length]);

  /** Prefer discrete source URLs; fall back to HLS master levels (exposes 1080 on adaptive). */
  const useHlsQualityMenu = hlsLevels.length > 1 && qualityOptions.length <= 1;

  const showPlayerMenu = providers.length > 1;
  const showDubMenu = dubs.length > 1;
  const showDubChip = dubs.length >= 1;
  const showQualityMenu =
    qualityOptions.length > 1 || (useHlsQualityMenu && hlsLevels.length > 1);
  const showQualityChip =
    qualityOptions.length >= 1 ||
    hlsLevels.length >= 1 ||
    Boolean(source && isIframe(source));
  const showSubsMenu = true;
  const activeHlsHeight =
    hlsLevelId >= 0
      ? hlsLevels.find((l) => l.id === hlsLevelId)?.height
      : hlsLevels.length
        ? Math.max(...hlsLevels.map((l) => l.height))
        : 0;
  const qualityLabel = useHlsQualityMenu
    ? hlsLevelId < 0
      ? "Авто"
      : activeHlsHeight
        ? `${snapQualityHeight(activeHlsHeight)}p`
        : "—"
    : source?.quality
      ? `${source.quality}p`
      : source && isIframe(source)
        ? "iframe"
        : "—";
  const subsLabel = !subsEnabled || subtitleTrack < 0
    ? "Выкл"
    : subtitleTracks.find((track) => track.id === subtitleTrack)?.label || "Вкл";

  const revealUi = useCallback(() => {
    setUiVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (mobileSettingsOpenRef.current || menuOpenRef.current) return;
      // Narrow: always tuck chrome after the delay (paused → only center play).
      if (narrowPlayerRef.current || !userPausedRef.current) {
        setUiVisible(false);
      }
    }, 2800);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => {
      const narrow = mq.matches;
      const wasNarrow = narrowPlayerRef.current;
      narrowPlayerRef.current = narrow;
      setNarrowPlayer(narrow);
      if (narrow) {
        // Clean frame by default on mobile (also fixes mount race with revealUi).
        setUiVisible(false);
      }
      if (!narrow) {
        mobileSettingsOpenRef.current = false;
        setMobileSettingsOpen(false);
      } else if (!wasNarrow) {
        setUiVisible(false);
      }
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    // In-player «Следующая серия» / auto-next: start fresh, no resume card.
    if (takeSkipResumeNav()) {
      holdForResumeRef.current = false;
      queueMicrotask(() => setResumeOffer(null));
      return;
    }

    // Apply pending seek after «Продолжить» navigated to another episode.
    const pending = takePendingResume(shikimoriId);
    if (pending && pending.episode === episode && pending.seconds > 0) {
      seekResumeRef.current = pending.seconds;
      if (pending.voice) {
        preferredDubRef.current = pending.voice;
        setPlayerVoice(pending.voice);
      }
      queueMicrotask(() => setResumeOffer(null));
      return;
    }

    // Room sync owns playback position — don't interrupt with a resume card.
    if (roomCode) {
      queueMicrotask(() => setResumeOffer(null));
      return;
    }

    let cancelled = false;
    const guest = findGuestProgressForAnime(shikimoriId);

    const finish = (offer: ResumeOffer | null) => {
      if (cancelled) return;
      if (!offer) {
        holdForResumeRef.current = false;
        setResumeOffer(null);
        return;
      }
      const fp = resumeFingerprint(offer);
      if (isResumeDismissed(shikimoriId, fp)) {
        holdForResumeRef.current = false;
        setResumeOffer(null);
        return;
      }
      if (!shouldOfferResume(offer, episode)) {
        holdForResumeRef.current = false;
        setResumeOffer(null);
        return;
      }
      setResumeOffer(offer);
      // Hold autoplay until the viewer chooses continue / dismiss.
      holdForResumeRef.current = true;
      userPausedRef.current = true;
      const video = videoRef.current;
      if (video && !video.paused) video.pause();
      setPaused(true);
      setUiVisible(true);
    };

    void fetch("/api/progress", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json()) as {
          items?: Array<{
            shikimoriId: number;
            slug: string;
            title: string;
            episode: number;
            seconds?: number;
            updatedAt?: string;
          }>;
        };
        return (
          data.items?.find((x) => Number(x.shikimoriId) === Number(shikimoriId)) ||
          null
        );
      })
      .catch(() => null)
      .then((apiRow) => {
        if (cancelled) return;
        finish(pickResumeOffer(shikimoriId, guest, apiRow));
      });

    return () => {
      cancelled = true;
    };
  }, [shikimoriId, episode, slug, roomCode]);

  /** Re-enter fullscreen after hard-nav remount when user was already fullscreen.
   * Soft next-episode nav keeps the same shell (key=slug) so FS usually never exits.
   * Hard-nav / gesture-policy: peek flag (Strict Mode safe), retry, then arm gesture. */
  useEffect(() => {
    if (!peekRestoreFullscreenNav()) return;
    let cancelled = false;
    let armed = false;
    let gestureShell: HTMLElement | null = null;

    const tryEnter = async () => {
      if (cancelled) return;
      if (isPlayerFullscreenActive()) {
        clearRestoreFullscreenNav();
        return;
      }
      const result = await enterMediaFullscreen({
        shell: shellRef.current,
        video: videoRef.current,
      });
      if (result === "entered" || isPlayerFullscreenActive()) {
        clearRestoreFullscreenNav();
      }
    };

    const disarmGestureFallback = () => {
      gestureShell?.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
      gestureShell = null;
    };

    const onGesture = () => {
      void tryEnter();
      disarmGestureFallback();
    };

    const armGestureFallback = () => {
      if (armed || cancelled) return;
      if (!peekRestoreFullscreenNav()) return;
      armed = true;
      gestureShell = shellRef.current;
      gestureShell?.addEventListener("pointerdown", onGesture, { once: true });
      window.addEventListener("keydown", onGesture, { once: true });
    };

    const t0 = window.setTimeout(() => void tryEnter(), 0);
    const t1 = window.setTimeout(() => void tryEnter(), 400);
    const t2 = window.setTimeout(() => {
      void tryEnter();
      // Browsers often block FS without a fresh gesture after full navigation.
      armGestureFallback();
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      disarmGestureFallback();
    };
  }, [slug, episode]);

  const saveProgress = useCallback(
    (seconds: number) => {
      const voice = preferredDubRef.current || getPlayerVoice() || undefined;
      upsertGuestProgress({
        shikimoriId,
        slug,
        title,
        episode,
        seconds,
        poster: poster || undefined,
        voice,
        updatedAt: Date.now(),
      });
      // Progress API must never interrupt playback (guest / expired session → ok).
      void fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shikimoriId,
          slug,
          title,
          poster,
          episode,
          seconds,
        }),
      }).catch(() => undefined);
    },
    [shikimoriId, slug, title, episode, poster],
  );

  /**
   * Episode navigation.
   * Hard document assign avoids App Router soft-nav races with empty SSR sources.
   * While fullscreen, soft-push instead so the same player shell (key=slug) stays
   * mounted and browser fullscreen is not torn down.
   */
  const goToEpisode = useCallback(
    (target: number, opts?: { fromNextEpisode?: boolean; fromRoom?: boolean; slug?: string }) => {
      if (!Number.isFinite(target) || target < 1) return;
      const total = episodesTotalRef.current;
      if (total > 0 && target > total) return;
      if (roomGuestRef.current && !opts?.fromRoom) return;
      const fromNext = Boolean(opts?.fromNextEpisode);
      if (fromNext) markInPlayerNextEpisodeNav();
      const room = roomCodeRef.current;
      const q = room ? `?room=${encodeURIComponent(room)}` : "";
      const base = pathPrefix === "/tv" ? "/tv" : "/watch";
      const url = `${base}/${opts?.slug ?? slugRef.current}/${target}${q}`;
      if (room && roomIsHostRef.current && !opts?.fromRoom) {
        // A9: tell the room first; keepalive survives the hard navigation.
        void fetch("/api/rooms", {
          method: "PATCH",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: room, episode: target, currentTime: 0, playing: true }),
        }).catch(() => undefined);
      }
      // Soft-nav whenever FS is active so the shell (fullscreen element) survives.
      if (isPlayerFullscreenActive()) {
        if (!fromNext) markInPlayerNextEpisodeNav();
        router.push(url);
        return;
      }
      window.location.assign(url);
    },
    [router, pathPrefix],
  );

  const goToEpisodeRef = useRef(goToEpisode);
  useEffect(() => {
    goToEpisodeRef.current = goToEpisode;
  });

  /**
   * Re-fetch resolve and swap the active source URL when CDN/proxy links die
   * (typical after ~20–40 min on signed playlists). Preserves playhead via seekResumeRef.
   */
  const refreshStreamSource = useCallback(async (): Promise<boolean> => {
    if (!resolveQuery?.title || !bridgeOk || refreshingStreamRef.current) return false;
    if (streamRefreshAttemptsRef.current >= 2) return false;
    streamRefreshAttemptsRef.current += 1;
    refreshingStreamRef.current = true;
    try {
      const video = videoRef.current;
      if (video && video.currentTime > 0.5) {
        seekResumeRef.current = video.currentTime;
      }
      const q = new URLSearchParams({
        title: resolveQuery.title,
        episode: String(resolveQuery.episode),
      });
      if (resolveQuery.titleEn) q.set("title_en", resolveQuery.titleEn);
      if (resolveQuery.shikimoriId != null && String(resolveQuery.shikimoriId)) {
        q.set("shikimori_id", String(resolveQuery.shikimoriId));
      }
      if (resolveQuery.anilibriaId != null && String(resolveQuery.anilibriaId)) {
        q.set("anilibria_id", String(resolveQuery.anilibriaId));
      }
      if (resolveQuery.kind) q.set("kind", String(resolveQuery.kind));
      if (resolveQuery.year != null && Number.isFinite(Number(resolveQuery.year))) {
        q.set("year", String(Math.trunc(Number(resolveQuery.year))));
      }
      const res = await fetch(`/api/watch/resolve?${q.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { sources?: WatchSource[] };
      const incoming = Array.isArray(data.sources) ? data.sources : [];
      if (!incoming.length) return false;

      const current = sources[activeRef.current] || null;
      let nextIdx = 0;
      if (current) {
        const match = incoming.findIndex(
          (s) =>
            s.provider === current.provider &&
            voiceOf(s) === voiceOf(current) &&
            (s.quality || 0) === (current.quality || 0),
        );
        const soft =
          match >= 0
            ? match
            : incoming.findIndex((s) => s.provider === current.provider);
        nextIdx = soft >= 0 ? soft : pickDefaultSource(incoming, providerOrder, pickSourceOptions);
      } else {
        nextIdx = pickDefaultSource(incoming, providerOrder, pickSourceOptions);
      }

      const next = incoming[nextIdx];
      if (!next?.hlsUrl) return false;
      // Force media effect to re-run even if the CDN path looks identical.
      next.hlsUrl = withCacheBust(next.hlsUrl);

      setSources(incoming);
      setActive(nextIdx);
      setError(null);
      setBuffering(true);
      return true;
    } catch {
      return false;
    } finally {
      refreshingStreamRef.current = false;
    }
  }, [resolveQuery, bridgeOk, sources, providerOrder, pickSourceOptions, setBuffering]);

  const refreshStreamSourceRef = useRef(refreshStreamSource);
  useEffect(() => {
    refreshStreamSourceRef.current = refreshStreamSource;
  });

  const onResumeContinue = useCallback(() => {
    if (!resumeOffer) return;
    const offer = resumeOffer;
    dismissResumeOffer(shikimoriId, resumeFingerprint(offer));
    setResumeOffer(null);
    holdForResumeRef.current = false;
    if (offer.voice) {
      preferredDubRef.current = offer.voice;
      setPlayerVoice(offer.voice);
    }
    if (offer.episode !== episode) {
      setPendingResume(offer);
      const base = pathPrefix === "/tv" ? "/tv" : "/watch";
      window.location.assign(`${base}/${offer.slug}/${offer.episode}`);
      return;
    }
    const video = videoRef.current;
    if (offer.seconds > 0) {
      seekResumeRef.current = offer.seconds;
      if (video) {
        try {
          video.currentTime = offer.seconds;
        } catch {
          /* seek after meta */
        }
      }
    }
    userPausedRef.current = false;
    if (video) void video.play().catch(() => undefined);
    setPaused(false);
  }, [resumeOffer, shikimoriId, episode, pathPrefix]);

  const onResumeDismiss = useCallback(() => {
    if (resumeOffer) {
      dismissResumeOffer(shikimoriId, resumeFingerprint(resumeOffer));
    }
    setResumeOffer(null);
    holdForResumeRef.current = false;
    userPausedRef.current = false;
    const video = videoRef.current;
    if (video) void video.play().catch(() => undefined);
    setPaused(false);
  }, [resumeOffer, shikimoriId]);

  // Playback is reported by useRoomSync from <video> events (A5); kept so the
  // existing call sites need no changes.
  const reportRoomSync = useCallback((playing: boolean, time?: number) => {
    void playing;
    void time;
  }, []);

  const hasOpeningMeta =
    openingStopOf(source?.opening) != null ||
    (crowdOpeningEnd != null && crowdOpeningEnd > 0);
  const endingStartMeta =
    (typeof source?.ending?.start === "number" && source.ending.start > 0
      ? source.ending.start
      : null) ?? (crowdEndingStart && crowdEndingStart > 0 ? crowdEndingStart : null);

  const skipOpening = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const metaStop =
      openingStopOf(source?.opening) ??
      (crowdOpeningEnd && crowdOpeningEnd > 0 ? crowdOpeningEnd : null);
    if (metaStop == null || !(metaStop > 0) || video.currentTime >= metaStop - 0.25) {
      return;
    }
    video.currentTime = metaStop;
    setShowOp(false);
    reportRoomSync(!video.paused, metaStop);
    revealUi();
  }, [source?.opening, crowdOpeningEnd, revealUi, reportRoomSync]);

  const skipEnding = useCallback(() => {
    if (episode < episodesTotal) {
      goToEpisode(episode + 1, { fromNextEpisode: true });
      return;
    }
    const video = videoRef.current;
    if (video) video.currentTime = video.duration || video.currentTime;
  }, [episode, episodesTotal, goToEpisode]);

  const recoverPlayback = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setError(null);
    setBuffering(true);
    hlsRecoveryRef.current?.nudge();
    try {
      const hls = hlsRef.current;
      if (hls) hls.startLoad();
    } catch {
      /* ignore */
    }
    try {
      await video.play();
      if (!video.paused && video.readyState >= 2) {
        setBuffering(false);
        return;
      }
    } catch {
      /* fall through */
    }
    if (video.currentTime > 0.5) seekResumeRef.current = video.currentTime;
    // Soft remount of the same URL (cache-bust inside media effect via nonce).
    setMediaReloadNonce((n) => n + 1);
    // If remount still fails, media effect onExhausted will re-resolve.
    window.setTimeout(() => {
      const v = videoRef.current;
      if (v && v.paused && !userPausedRef.current) {
        void refreshStreamSourceRef.current();
      }
    }, 4000);
  }, [setBuffering]);

  const togglePause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      void (async () => {
        try {
          await video.play();
          reportRoomSync(true);
          // Stalled after long pause: play() resolves but nothing buffers.
          window.setTimeout(() => {
            const v = videoRef.current;
            if (
              !v ||
              userPausedRef.current ||
              v.ended ||
              !v.paused && v.readyState >= 3
            ) {
              return;
            }
            void recoverPlayback();
          }, 1500);
        } catch {
          await recoverPlayback();
          reportRoomSync(true);
        }
      })();
      revealUi();
    } else {
      userPausedRef.current = true;
      video.pause();
      reportRoomSync(false);
      // Mobile: paused → clean frame + center play only (no sticky chrome).
      if (narrowPlayerRef.current) setUiVisible(false);
      else revealUi();
    }
  }, [revealUi, reportRoomSync, recoverPlayback]);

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
    revealUi();
  }, [revealUi]);

  const toggleFs = useCallback(() => {
    void toggleMediaFullscreen({
      shell: shellRef.current,
      video: videoRef.current,
    });
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !canUsePictureInPicture(video)) return;
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      setPipSupported(false);
    }
    revealUi();
  }, [revealUi]);

  const skipOpeningRef = useRef(skipOpening);
  const togglePauseRef = useRef(togglePause);
  const toggleMuteRef = useRef(toggleMute);
  const toggleFsRef = useRef(toggleFs);
  const revealUiRef = useRef(revealUi);
  const saveProgressRef = useRef(saveProgress);
  const reportRoomSyncRef = useRef(reportRoomSync);
  useEffect(() => {
    skipOpeningRef.current = skipOpening;
    togglePauseRef.current = togglePause;
    toggleMuteRef.current = toggleMute;
    toggleFsRef.current = toggleFs;
    revealUiRef.current = revealUi;
    saveProgressRef.current = saveProgress;
    reportRoomSyncRef.current = reportRoomSync;
    menuOpenRef.current = menuOpen != null;
  });

  const closeMenus = useCallback(() => {
    menuOpenRef.current = false;
    setMenuOpen(null);
    setMobileToolsOpen(false);
    mobileSettingsOpenRef.current = false;
    setMobileSettingsOpen(false);
  }, []);

  const openMobileSettings = useCallback(() => {
    mobileSettingsOpenRef.current = true;
    setMobileSettingsOpen(true);
    setMobileToolsOpen(false);
    setMenuOpen(null);
    menuOpenRef.current = false;
    revealUi();
  }, [revealUi]);

  const closeMobileSettings = useCallback(() => {
    mobileSettingsOpenRef.current = false;
    setMobileSettingsOpen(false);
    setMenuOpen(null);
    menuOpenRef.current = false;
  }, []);

  const toggleMenu = useCallback(
    (id: "player" | "dub" | "quality" | "subs" | "speed") => {
      setMenuOpen((cur) => {
        const next = cur === id ? null : id;
        menuOpenRef.current = next != null;
        return next;
      });
      revealUi();
    },
    [revealUi],
  );

  const applyPlaybackRate = useCallback(
    (rate: PlaybackRate) => {
      const video = videoRef.current;
      if (video) video.playbackRate = rate;
      playbackRateRef.current = rate;
      setPlaybackRate(rate);
      setPlaybackRatePref(rate);
      closeMenus();
      revealUi();
    },
    [closeMenus, revealUi],
  );

  const changeSource = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= sources.length || idx === active) {
        closeMenus();
        return;
      }
      const video = videoRef.current;
      if (video) seekResumeRef.current = video.currentTime;
      const next = sources[idx];
      if (next) {
        const dub = voiceOf(next);
        if (dub) preferredDubRef.current = dub;
        if (typeof next.quality === "number" && next.quality > 0) {
          setPlayerQuality(next.quality);
        }
      }
      setActive(idx);
      closeMenus();
      revealUi();
    },
    [sources, active, closeMenus, revealUi],
  );

  const changeProvider = useCallback(
    (provider: StreamProvider) => {
      setError(null);
      setPlayerProvider(provider);
      setEmptyPreferProvider(provider);
      const hasProvider = sources.some((s) => s.provider === provider);
      if (!hasProvider) {
        // Re-resolve so the picker can load providers that weren't in SSR/enrich.
        retryResolve(provider);
        closeMenus();
        revealUi();
        return;
      }
      const preferDub = preferredDubRef.current || activeDub;
      const preferQ = source?.quality ?? getPlayerQuality() ?? undefined;
      const idx = findSourceIndex(sources, provider, preferDub, preferQ);
      changeSource(idx);
    },
    [
      sources,
      activeDub,
      source?.quality,
      changeSource,
      retryResolve,
      closeMenus,
      revealUi,
    ],
  );

  const applyHlsLevel = useCallback(
    (levelId: number) => {
      const hls = hlsRef.current;
      if (!hls) return;
      if (levelId < 0) {
        hls.currentLevel = -1;
        setHlsLevelId(-1);
      } else {
        hls.currentLevel = levelId;
        setHlsLevelId(levelId);
        const height = hlsLevelHeight(hls.levels[levelId] || {});
        if (height > 0) setPlayerQuality(snapQualityHeight(height));
      }
      closeMenus();
      revealUi();
    },
    [closeMenus, revealUi],
  );

  const changeDub = useCallback(
    (dub: string) => {
      preferredDubRef.current = dub;
      setPlayerVoice(dub);
      const preferQ = source?.quality ?? getPlayerQuality() ?? undefined;
      const idx = findSourceIndex(sources, activeProvider, dub, preferQ);
      changeSource(idx);
    },
    [sources, activeProvider, source?.quality, changeSource],
  );

  const applySubtitleTrack = useCallback(
    (id: number) => {
      setSubtitleTrack(id);
      const enabled = id >= 0;
      setSubsEnabled(enabled);
      setSubtitlesEnabled(enabled);
      const hls = hlsRef.current;
      if (hls) {
        hls.subtitleDisplay = enabled;
        hls.subtitleTrack = id;
      }
      const video = videoRef.current;
      if (video) applyNativeSubtitleTrack(video, id);
      closeMenus();
      revealUi();
    },
    [closeMenus, revealUi],
  );

  const applySubtitleFont = useCallback(
    (size: SubtitleFontSize) => {
      setSubsFont(size);
      setSubtitleFontSize(size);
      revealUi();
    },
    [revealUi],
  );

  const tryOtherSource = useCallback(() => {
    setError(null);
    const current = sources[active];
    const currentProvider = current?.provider;

    // 1) Another provider already loaded
    for (const p of providerOrder) {
      if (p === currentProvider) continue;
      if (sources.some((s) => s.provider === p)) {
        changeProvider(p);
        return;
      }
    }

    // 2) Another quality / voice of the same provider
    if (currentProvider) {
      const alt = sources.findIndex(
        (s, i) => i !== active && s.provider === currentProvider,
      );
      if (alt >= 0) {
        changeSource(alt);
        return;
      }
    }

    // 3) Force resolve next provider in order
    const idx = currentProvider ? providerOrder.indexOf(currentProvider) : -1;
    const next =
      providerOrder[(idx + 1) % providerOrder.length] || providerOrder[0];
    if (next) changeProvider(next);
  }, [sources, active, changeProvider, changeSource, providerOrder]);

  const flipCompareSources = useCallback(() => {
    if (compareBIndex == null || compareBIndex < 0 || compareBIndex >= sources.length) {
      return;
    }
    const video = videoRef.current;
    if (video) seekResumeRef.current = video.currentTime;
    const prevA = active;
    setActive(compareBIndex);
    setCompareBIndex(prevA);
    setCompareAudioFocus((f) => (f === "a" ? "b" : "a"));
  }, [active, compareBIndex, sources.length]);

  const setCompareFocus = useCallback((pane: "a" | "b") => {
    setCompareAudioFocus(pane);
    const primary = videoRef.current;
    const secondary = compareVideoRef.current;
    if (!primary) return;
    if (pane === "a") {
      primary.muted = muted;
      if (secondary) secondary.muted = true;
    } else {
      primary.muted = true;
      if (secondary) {
        secondary.muted = muted;
        secondary.volume = volume;
      }
    }
  }, [muted, volume]);

  const onCastClick = useCallback(async () => {
    if (castBusy || iframeMode || !source?.hlsUrl) return;
    setCastBusy(true);
    setCastHint(null);
    try {
      if (airplayAvailable && canUseAirPlay(videoRef.current)) {
        const result = showAirPlayPicker(videoRef.current);
        if (!result.ok) setCastHint(result.reason);
        return;
      }
      const result = await castMediaUrl({
        url: source.hlsUrl,
        title: `${title} · серия ${episode}`,
        poster,
      });
      if (!result.ok) setCastHint(result.reason);
    } finally {
      setCastBusy(false);
    }
  }, [castBusy, iframeMode, source?.hlsUrl, airplayAvailable, title, episode, poster]);

  const onDownloadClick = useCallback(async () => {
    if (downloadBusy || iframeMode || !source?.hlsUrl) return;
    if (!isInstalledPwa()) {
      setDownloadHint(
        "Скачивание только в установленном PWA. На телефоне: «Поделиться» → «На экран „Домой“» (iOS) или меню Chrome → «Установить приложение».",
      );
      return;
    }
    if (offlineSaved) {
      setDownloadBusy(true);
      try {
        await removeEpisodeOffline(slug, episode);
        setOfflineSaved(false);
        setDownloadHint("Офлайн-копия удалена.");
      } finally {
        setDownloadBusy(false);
      }
      return;
    }
    setDownloadBusy(true);
    setDownloadHint(null);
    try {
      const result = await downloadEpisodeOffline({
        slug,
        episode,
        title,
        streamUrl: source.hlsUrl,
      });
      if (result.ok) {
        setOfflineSaved(true);
        setDownloadHint("Серия сохранена для офлайн-просмотра.");
        void cleanupOfflineQueue().catch(() => undefined);
      } else {
        setDownloadHint(result.reason);
      }
    } finally {
      setDownloadBusy(false);
    }
  }, [
    downloadBusy,
    iframeMode,
    source?.hlsUrl,
    offlineSaved,
    slug,
    episode,
    title,
  ]);

  // Re-apply localStorage provider/voice/quality after mount (SSR has no storage).
  useEffect(() => {
    const savedProvider = getPlayerProvider();
    const savedVoice = getPlayerVoice();
    const savedQuality = getPlayerQuality();
    if (!savedProvider && !savedVoice && !savedQuality) return;

    queueMicrotask(() => {
    setActive((cur) => {
      const current = sources[cur];
      if (!current) return pickDefaultSource(sources, providerOrder, pickSourceOptions);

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

      const qualityPool = sources.filter((s) => {
        if (savedProvAvailable && s.provider !== savedProvider) return false;
        if (!savedProvAvailable && s.provider !== current.provider) return false;
        if (savedVoiceAvailable && voiceOf(s) !== savedVoice) return false;
        return true;
      });
      const savedQualityAvailable =
        !!savedQuality && qualityPool.some((s) => s.quality === savedQuality);
      const qualityOk =
        !savedQualityAvailable || current.quality === savedQuality;

      if (providerOk && voiceOk && qualityOk) return cur;
      return pickDefaultSource(sources, providerOrder, pickSourceOptions);
    });
    });
  }, [sources, providerOrder, pickSourceOptions]);

  // Media attach (HLS / MP4 / iframe last-resort)
  useEffect(() => {
    const video = videoRef.current;
    if (!source?.hlsUrl) return;

    const generation = ++mediaGenerationRef.current;
    queueMicrotask(() => {
      setError(null);
      setBuffering(true);
      setShowOp(false);
      setShowEd(false);
      setShowEndedCard(false);
      setSubtitleTracks([]);
      setSubtitleTrack(-1);
      if (isIframe(source)) {
        setBuffering(false);
        setPaused(false);
      }
    });

    if (isIframe(source)) {
      return () => undefined;
    }

    if (!video) return;
    // Keep pause intent across quality switches; only autoplay on fresh episode load.
    const resumeAt = seekResumeRef.current;
    if (resumeAt == null && !holdForResumeRef.current && !roomCodeRef.current) {
      userPausedRef.current = false;
    }
    applyPlayerVolume(video);
    video.playbackRate = playbackRateRef.current;
    queueMicrotask(() => {
      setVolume(video.volume);
      setMuted(video.muted);
    });
    if (video.volume > 0) volumeBeforeMute.current = video.volume;
    let lastSaved = 0;
    const streamUrl =
      mediaReloadNonce > 0 ? withCacheBust(source.hlsUrl) : source.hlsUrl;

    const clearBufferShowTimer = () => {
      if (bufferShowTimerRef.current != null) {
        window.clearTimeout(bufferShowTimerRef.current);
        bufferShowTimerRef.current = null;
      }
    };
    const hideBuffering = () => {
      clearBufferShowTimer();
      setBuffering(false);
    };
    /** Debounce waiting/stalled — HLS often fires these while frames still advance. */
    const showBufferingSoon = () => {
      if (userPausedRef.current || video.ended) return;
      clearBufferShowTimer();
      bufferShowTimerRef.current = window.setTimeout(() => {
        bufferShowTimerRef.current = null;
        if (userPausedRef.current || video.ended) return;
        // Already producing frames → false positive; skip overlay.
        if (!video.paused && video.readyState >= 3) return;
        setBuffering(true);
      }, 280);
    };

    const onWaiting = () => {
      showBufferingSoon();
    };
    const onPlaying = () => {
      // HLS / src attach often resets rate to 1; keep saved preference applied.
      if (video.playbackRate !== playbackRateRef.current) {
        video.playbackRate = playbackRateRef.current;
      }
      setPaused(false);
      hideBuffering();
      bumpPresenceTick();
    };
    const onPause = () => {
      // Do NOT set userPausedRef here — buffer stalls / tab freezes also fire pause.
      // Intentional pauses go through togglePause / resume hold.
      setPaused(true);
      if (narrowPlayerRef.current) setUiVisible(false);
      else setUiVisible(true);
      if (video.ended || userPausedRef.current) hideBuffering();
    };
    const onStalled = () => {
      if (userPausedRef.current || video.ended) return;
      showBufferingSoon();
      hlsRecoveryRef.current?.nudge();
      try {
        hlsRef.current?.startLoad();
      } catch {
        /* ignore */
      }
    };
    const onCanPlay = () => {
      if (!video.paused) hideBuffering();
    };
    const onSeeking = () => {
      if (userPausedRef.current || video.ended) return;
      clearBufferShowTimer();
      setBuffering(true);
    };
    const onSeeked = () => {
      if (!video.paused && video.readyState >= 2) hideBuffering();
      bumpPresenceTick();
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
        const end = video.buffered.end(video.buffered.length - 1);
        setBuffered(end);
      } catch {
        /* ignore */
      }
    };

    const onTime = () => {
      const t = video.currentTime || 0;
      // Clear stuck waiting/stalled UI while frames are actually advancing.
      if (bufferingRef.current && !video.paused && video.readyState >= 2) {
        hideBuffering();
      }
      setCurrent(t);
      setShowOp(inOpeningRange(t, source.opening, video.duration || 0, crowdOpeningEnd));

      if (
        autoSkipOpening &&
        !roomGuestRef.current &&
        !autoSkipDoneRef.current &&
        hasOpeningMeta &&
        inOpeningRange(t, source.opening, video.duration || 0, crowdOpeningEnd)
      ) {
        autoSkipDoneRef.current = true;
        const metaStop =
          openingStopOf(source.opening) ??
          (crowdOpeningEnd && crowdOpeningEnd > 0 ? crowdOpeningEnd : null);
        if (metaStop != null && t < metaStop - 0.25) {
          video.currentTime = metaStop;
          setShowOp(false);
        }
      }

      const edStart = endingStartMeta;
      const dur = video.duration || 0;
      const ep = episodeRef.current;
      const total = episodesTotalRef.current;
      if (typeof edStart === "number" && edStart > 0 && t >= edStart - 1) {
        setShowEd(true);
        if (
          getAutoSkipEnding() &&
          !roomCodeRef.current &&
          !autoSkipEdDoneRef.current &&
          ep < total
        ) {
          autoSkipEdDoneRef.current = true;
          goToEpisodeRef.current(ep + 1, { fromNextEpisode: true });
          return;
        }
      } else {
        setShowEd(false);
      }

      // Next-episode countdown in last 15s when another aired ep exists.
      if (dur > 60 && ep < total && t >= dur - 15) {
        setNextCountdown(Math.max(1, Math.ceil(dur - t)));
      } else {
        setNextCountdown(null);
      }
      if (
        !nextEpPrefetchDoneRef.current &&
        dur > 45 &&
        t / dur >= 0.75 &&
        ep >= 1 &&
        total > ep
      ) {
        nextEpPrefetchDoneRef.current = true;
        const nextEp = ep + 1;
        try {
          const link = document.createElement("link");
          link.rel = "prefetch";
          link.href = `${pathPrefix === "/tv" ? "/tv" : "/watch"}/${slugRef.current}/${nextEp}`;
          document.head.appendChild(link);
        } catch {
          /* ignore */
        }
        const rq = resolveQuery;
        if (rq?.title && bridgeOk) {
          const pq = new URLSearchParams({
            title: rq.title,
            episode: String(nextEp),
          });
          if (rq.titleEn) pq.set("title_en", rq.titleEn);
          if (rq.shikimoriId != null && String(rq.shikimoriId)) {
            pq.set("shikimori_id", String(rq.shikimoriId));
          }
          if (rq.anilibriaId != null && String(rq.anilibriaId)) {
            pq.set("anilibria_id", String(rq.anilibriaId));
          }
          if (rq.kind) pq.set("kind", String(rq.kind));
          if (rq.year != null && Number.isFinite(Number(rq.year))) {
            pq.set("year", String(Math.trunc(Number(rq.year))));
          }
          // Prefetch and store in client cache so episode N+1 loads instantly.
          void fetch(`/api/watch/resolve?${pq.toString()}`, {
            cache: "no-store",
          })
            .then(async (res) => {
              if (!res.ok) return;
              const data = await res.json();
              setResolveClientCached(pq, data);
            })
            .catch(() => undefined);
        }
      }

      const sec = Math.floor(t);
      if (sec - lastSaved < 8) return;
      lastSaved = sec;
      saveProgressRef.current(sec);
    };

    const goNextEpisode = () => {
      if (!autoNextArmedRef.current) return;
      // Rooms: only the host advances; guests follow the room's episode (A9/A10).
      if (roomCodeRef.current && roomGuestRef.current) return;
      const ep = episodeRef.current;
      const total = episodesTotalRef.current;
      if (!(ep < total)) return;
      autoNextArmedRef.current = false;
      goToEpisodeRef.current(ep + 1, { fromNextEpisode: true });
    };

    const onEnded = () => {
      const endedAt = Math.floor(video.duration || video.currentTime || 0);
      saveProgressRef.current(endedAt);
      if (roomGuestRef.current) return; // A10: no ended card / stamp for guests
      openWatchStampRef.current(endedAt);
      setShowEndedCard(true);
      // Delay auto-next so stamp can be shared; still arm next after a beat.
      window.setTimeout(() => goNextEpisode(), 4500);
    };

    const syncNativeTextTracks = () => {
      const tracks = listNativeSubtitleTracks(video, (n) =>
        `Дорожка ${n}`,
      );
      setSubtitleTracks(tracks);
      const preferOn = getSubtitlesEnabled();
      if (preferOn && tracks.length) {
        const id = tracks[0]!.id;
        applyNativeSubtitleTrack(video, id);
        setSubtitleTrack(id);
        setSubsEnabled(true);
      } else {
        applyNativeSubtitleTrack(video, -1);
        setSubtitleTrack(-1);
      }
    };

    const hideNativeSubs = () => {
      if (!video.textTracks) return;
      for (let i = 0; i < video.textTracks.length; i++) {
        const track = video.textTracks[i];
        if (!track) continue;
        if (track.kind !== "subtitles" && track.kind !== "captions") continue;
        track.mode = "hidden";
      }
    };

    const onNativeTextTrackAdded = (ev: Event) => {
      const track = (ev as TrackEvent).track;
      if (
        track &&
        (track.kind === "subtitles" || track.kind === "captions") &&
        track.mode === "showing"
      ) {
        track.mode = "hidden";
      }
      syncNativeTextTracks();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (el?.isContentEditable) return;
      if (el?.closest?.("[contenteditable=true], [contenteditable='']")) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setHotkeysHelpOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        setHotkeysHelpOpen(false);
      }

      const kb = keybindsRef.current;

      if (keybindMatches(e, kb.play_pause)) {
        e.preventDefault();
        e.stopPropagation();
        togglePauseRef.current();
      } else if (keybindMatches(e, kb.seek_back)) {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - (e.key.startsWith("Arrow") ? 5 : 10));
        reportRoomSyncRef.current(!video.paused, video.currentTime);
        revealUiRef.current();
      } else if (keybindMatches(e, kb.seek_forward)) {
        e.preventDefault();
        video.currentTime = video.currentTime + (e.key.startsWith("Arrow") ? 5 : 10);
        reportRoomSyncRef.current(!video.paused, video.currentTime);
        revealUiRef.current();
      } else if (keybindMatches(e, kb.fullscreen)) {
        e.preventDefault();
        toggleFsRef.current();
      } else if (keybindMatches(e, kb.mute)) {
        e.preventDefault();
        toggleMuteRef.current();
      } else if (keybindMatches(e, kb.next_episode)) {
        const ep = episodeRef.current;
        const total = episodesTotalRef.current;
        if (ep < total) {
          goToEpisodeRef.current(ep + 1, { fromNextEpisode: true });
        }
      } else if (keybindMatches(e, kb.prev_episode)) {
        const ep = episodeRef.current;
        if (ep > 1) {
          goToEpisodeRef.current(ep - 1, { fromNextEpisode: true });
        }
      } else if (keybindMatches(e, kb.skip_opening)) {
        skipOpeningRef.current();
      } else if (keybindMatches(e, kb.volume_up)) {
        e.preventDefault();
        video.volume = Math.min(1, video.volume + 0.05);
        video.muted = false;
      } else if (keybindMatches(e, kb.volume_down)) {
        e.preventDefault();
        video.volume = Math.max(0, video.volume - 0.05);
      } else if (keybindMatches(e, kb.rate_down)) {
        const rates = PLAYBACK_RATES;
        const cur = playbackRateRef.current;
        const idx = rates.indexOf(cur);
        const next = rates[Math.max(0, (idx < 0 ? rates.indexOf(1) : idx) - 1)];
        if (next != null && next !== cur) {
          e.preventDefault();
          video.playbackRate = next;
          playbackRateRef.current = next;
          setPlaybackRate(next);
          setPlaybackRatePref(next);
          revealUiRef.current();
        }
      } else if (keybindMatches(e, kb.rate_up)) {
        const rates = PLAYBACK_RATES;
        const cur = playbackRateRef.current;
        const idx = rates.indexOf(cur);
        const next = rates[Math.min(rates.length - 1, (idx < 0 ? rates.indexOf(1) : idx) + 1)];
        if (next != null && next !== cur) {
          e.preventDefault();
          video.playbackRate = next;
          playbackRateRef.current = next;
          setPlaybackRate(next);
          setPlaybackRatePref(next);
          revealUiRef.current();
        }
      }
    };

    const loadTimeout = window.setTimeout(() => {
      if (generation !== mediaGenerationRef.current) return;
      if (video.readyState < 2 && !userPausedRef.current) {
        setBuffering(true);
        void refreshStreamSourceRef.current().then((ok) => {
          if (!ok && generation === mediaGenerationRef.current) {
            setBuffering(false);
            setError("Поток не отвечает. Попробуй другой источник.");
          }
        });
      }
    }, 20000);

    const tryPlay = () => {
      // Re-apply after media attach — browsers reset playbackRate when src/HLS loads.
      video.playbackRate = playbackRateRef.current;
      const resume = seekResumeRef.current;
      const deep = deepLinkSeekRef.current;
      if (typeof deep === "number" && deep > 0) {
        video.currentTime = deep;
        deepLinkSeekRef.current = null;
        seekResumeRef.current = null;
      } else if (typeof resume === "number" && resume > 0) {
        video.currentTime = resume;
        seekResumeRef.current = null;
      }
      if (userPausedRef.current) return;
      void video.play().catch(() => undefined);
    };

    const onFatalExhausted = () => {
      if (generation !== mediaGenerationRef.current) return;
      if (video.currentTime > 0.5) seekResumeRef.current = video.currentTime;
      // Try next HLS provider before remount/re-resolve.
      const cur = activeRef.current;
      const nextNative = sources.findIndex(
        (s, i) => i > cur && !isIframe(s) && !isProgressiveMp4(s),
      );
      if (nextNative >= 0) {
        setActive(nextNative);
        setError("Источник оборвался — переключаю на следующий.");
        return;
      }
      if (hardReloadUrlRef.current !== source.hlsUrl) {
        hardReloadUrlRef.current = source.hlsUrl;
        setMediaReloadNonce((n) => n + 1);
        return;
      }
      hardReloadUrlRef.current = null;
      void refreshStreamSourceRef.current().then((ok) => {
        if (!ok && generation === mediaGenerationRef.current) {
          setBuffering(false);
          setError("Не удалось загрузить поток. Попробуй другой источник.");
        }
      });
    };

    // Destroy any prior instance first (React Strict Mode remount / source switch).
    hlsRecoveryRef.current?.dispose();
    hlsRecoveryRef.current = null;
    destroyHls(hlsRef.current);
    hlsRef.current = null;
    setHlsLevels([]);
    setHlsLevelId(-1);

    // Prefer Apple native HLS when available (iOS / Safari) — don't force hls.js.
    const useNativeHls =
      !isProgressiveMp4(source) && shouldPreferNativeHls(video);

    if (isProgressiveMp4(source) || useNativeHls) {
      video.src = streamUrl;
      video.addEventListener("loadedmetadata", tryPlay, { once: true });
      video.addEventListener(
        "loadedmetadata",
        () => {
          hideNativeSubs();
          syncNativeTextTracks();
        },
        { once: true },
      );
      video.addEventListener("error", onFatalExhausted);
      // Safari often adds textTracks after metadata.
      video.textTracks?.addEventListener("addtrack", onNativeTextTrackAdded);
    } else if (Hls.isSupported()) {
      const hls = new Hls({ ...HLS_FAST });
      hlsRef.current = hls;
      const recovery = bindHlsRecovery(hls, {
        onRecovering: () => {
          if (generation === mediaGenerationRef.current) setBuffering(true);
        },
        onExhausted: () => onFatalExhausted(),
      });
      hlsRecoveryRef.current = recovery;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const levels = (hls.levels || [])
          .map((level, id) => ({
            id,
            height: snapQualityHeight(hlsLevelHeight(level)),
          }))
          .filter((l) => l.height > 0);
        // Dedupe identical snapped heights, keep first (usually highest bitrate).
        const seen = new Set<number>();
        const unique = levels.filter((l) => {
          if (seen.has(l.height)) return false;
          seen.add(l.height);
          return true;
        });
        setHlsLevels(unique);

        // Fast first frame at mid (~480–720), then climb to saved pref / 1080 without locking ABR.
        const preferred = getPlayerQuality();
        const targetHeight = preferred || 1080;
        const target =
          unique.find((l) => l.height === targetHeight) ||
          unique.find((l) => Math.abs(l.height - targetHeight) <= 24) ||
          [...unique]
            .filter((l) => l.height <= targetHeight)
            .sort((a, b) => b.height - a.height)[0] ||
          [...unique].sort((a, b) => b.height - a.height)[0];
        const ascending = [...unique].sort((a, b) => a.height - b.height);
        const midLevel = ascending[Math.floor((ascending.length - 1) / 2)];
        const start =
          unique.find((l) => l.height === 720) ||
          unique.find((l) => l.height === 480) ||
          midLevel ||
          [...unique]
            .filter((l) => l.height > 0 && l.height <= 720)
            .sort((a, b) => b.height - a.height)[0] ||
          target;
        if (start) {
          hls.startLevel = start.id;
        }
        if (target && start && target.id !== start.id) {
          const climb = () => {
            try {
              hls.nextLevel = target.id;
              hls.config.maxBufferLength = 24;
            } catch {
              /* ignore */
            }
            hls.off(Hls.Events.FRAG_BUFFERED, climb);
          };
          hls.on(Hls.Events.FRAG_BUFFERED, climb);
        } else {
          const raiseBuf = () => {
            try {
              hls.config.maxBufferLength = 24;
            } catch {
              /* ignore */
            }
            hls.off(Hls.Events.FRAG_BUFFERED, raiseBuf);
          };
          hls.on(Hls.Events.FRAG_BUFFERED, raiseBuf);
        }
        setHlsLevelId(-1);
        tryPlay();
      });
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        const tracks = (hls.subtitleTracks || []).map((track, i) => ({
          id: i,
          label: track.name || track.lang || `Дорожка ${i + 1}`,
        }));
        setSubtitleTracks(tracks);
        const preferOn = getSubtitlesEnabled();
        if (preferOn && tracks.length) {
          hls.subtitleDisplay = true;
          hls.subtitleTrack = 0;
          setSubtitleTrack(0);
          setSubsEnabled(true);
        } else {
          hls.subtitleDisplay = false;
          hls.subtitleTrack = -1;
          setSubtitleTrack(-1);
        }
      });
      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (!video.paused) setBuffering(false);
      });
    } else {
      video.src = streamUrl;
      video.addEventListener("loadedmetadata", tryPlay, { once: true });
      video.addEventListener("error", onFatalExhausted);
    }

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (userPausedRef.current || video.ended) return;
      // Tab back after long idle — CDN tokens often die; nudge then remount if needed.
      hlsRecoveryRef.current?.nudge();
      if (video.paused || video.readyState < 2) {
        void video.play().catch(() => {
          if (video.currentTime > 0.5) seekResumeRef.current = video.currentTime;
          setMediaReloadNonce((n) => n + 1);
        });
      }
    };

    video.addEventListener("timeupdate", onTime);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("pause", onPause);
    video.addEventListener("stalled", onStalled);
    video.addEventListener("canplay", onCanPlay);
    video.addEventListener("seeking", onSeeking);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("durationchange", onMeta);
    video.addEventListener("volumechange", onVol);
    video.addEventListener("progress", onProgress);
    video.addEventListener("ended", onEnded);
    const onPipEnter = () => {
      setPipActive(true);
      setPipSupported(true);
    };
    const onPipLeave = () => setPipActive(false);
    video.addEventListener("enterpictureinpicture", onPipEnter);
    video.addEventListener("leavepictureinpicture", onPipLeave);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(loadTimeout);
      if (bufferShowTimerRef.current != null) {
        window.clearTimeout(bufferShowTimerRef.current);
        bufferShowTimerRef.current = null;
      }
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("stalled", onStalled);
      video.removeEventListener("canplay", onCanPlay);
      video.removeEventListener("seeking", onSeeking);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("durationchange", onMeta);
      video.removeEventListener("volumechange", onVol);
      video.removeEventListener("progress", onProgress);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("enterpictureinpicture", onPipEnter);
      video.removeEventListener("leavepictureinpicture", onPipLeave);
      video.removeEventListener("error", onFatalExhausted);
      video.textTracks?.removeEventListener("addtrack", onNativeTextTrackAdded);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVisibility);
      void exitPictureInPictureIfOwned(video);
      video.pause();
      hlsRecoveryRef.current?.dispose();
      hlsRecoveryRef.current = null;
      destroyHls(hlsRef.current);
      hlsRef.current = null;
      video.removeAttribute("src");
      video.load();
    };
    // episode/episodesTotal/slug/roomCode read via refs — must NOT remount media mid-watch
    // when resolve bumps the episode total.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- media lifecycle intentionally reads stable refs.
  }, [
    source?.hlsUrl,
    source?.type,
    source?.opening?.start,
    source?.opening?.stop,
    source?.ending?.start,
    mediaReloadNonce,
    autoSkipOpening,
    setBuffering,
  ]);

  useEffect(() => subscribeFullscreenChange(setIsFs), []);

  // AirPlay target availability (Safari) + allow attribute on the media element.
  useEffect(() => {
    if (iframeMode) {
      queueMicrotask(() => setAirplayAvailable(false));
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    try {
      video.setAttribute("x-webkit-airplay", "allow");
      video.disableRemotePlayback = false;
    } catch {
      /* ignore */
    }
    return subscribeAirPlayAvailability(video, setAirplayAvailable);
  }, [iframeMode, mediaReloadNonce, source?.hlsUrl]);

  // Side-by-side B pane: muted secondary HLS (not iframe), synced to primary time.
  const compareSource =
    compareMode && compareBIndex != null ? sources[compareBIndex] : null;
  const compareSideBySide = Boolean(
    compareSource &&
      source &&
      !isIframe(source) &&
      !isIframe(compareSource) &&
      compareSource.hlsUrl &&
      compareSource.hlsUrl !== source.hlsUrl,
  );

  useEffect(() => {
    if (!compareSideBySide || !compareSource) {
      destroyHls(compareHlsRef.current);
      compareHlsRef.current = null;
      const el = compareVideoRef.current;
      if (el) {
        el.removeAttribute("src");
        el.load();
      }
      return;
    }
    const video = compareVideoRef.current;
    if (!video) return;
    destroyHls(compareHlsRef.current);
    compareHlsRef.current = null;

    const url = compareSource.hlsUrl;
    const syncFromPrimary = () => {
      const primary = videoRef.current;
      if (!primary || !Number.isFinite(primary.currentTime)) return;
      if (Math.abs((video.currentTime || 0) - primary.currentTime) > 0.45) {
        try {
          video.currentTime = primary.currentTime;
        } catch {
          /* ignore */
        }
      }
      if (!primary.paused && video.paused) void video.play().catch(() => undefined);
      if (primary.paused && !video.paused) video.pause();
    };

    video.muted = compareAudioFocus !== "b" || muted;
    if (compareAudioFocus === "b") video.volume = volume;

    if (shouldPreferNativeHls(video) && video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
      video.addEventListener("loadedmetadata", syncFromPrimary, { once: true });
    } else if (Hls.isSupported()) {
      // startLevel -1 = ABR auto-select (hls.js 1.6+; legacy autoStartLevel removed)
      const hls = new Hls({ ...HLS_FAST, startLevel: -1 });
      compareHlsRef.current = hls
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, syncFromPrimary);
    } else {
      video.src = url;
    }

    const primary = videoRef.current;
    let raf = 0;
    const onTime = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        syncFromPrimary();
      });
    };
    primary?.addEventListener("timeupdate", onTime);
    primary?.addEventListener("play", syncFromPrimary);
    primary?.addEventListener("pause", syncFromPrimary);
    primary?.addEventListener("seeked", syncFromPrimary);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      primary?.removeEventListener("timeupdate", onTime);
      primary?.removeEventListener("play", syncFromPrimary);
      primary?.removeEventListener("pause", syncFromPrimary);
      primary?.removeEventListener("seeked", syncFromPrimary);
      destroyHls(compareHlsRef.current);
      compareHlsRef.current = null;
    };
  }, [
    compareSideBySide,
    compareSource,
    compareSource?.hlsUrl,
    compareAudioFocus,
    muted,
    volume,
  ]);

  useEffect(() => {
    if (!compareMode) return;
    queueMicrotask(() => setCompareFocus(compareAudioFocus));
  }, [compareMode, compareAudioFocus, setCompareFocus]);

  // Iframe hint: if the iframe-based player has been active for 60 s with no
  // explicit provider switch by the user, show a soft hint once per session
  // per title so they know alternatives may be available.
  useEffect(() => {
    if (!iframeMode) return;
    const sessionKey = `chm_iframe_hint_v1:${slug}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return; // already shown this session
    } catch { /* ignore */ }
    const timer = setTimeout(() => {
      try { sessionStorage.setItem(sessionKey, "1"); } catch { /* ignore */ }
      setError("Iframe-плеер может не работать — попробуйте другой источник");
    }, 60_000);
    return () => clearTimeout(timer);
  }, [iframeMode, slug, active]);

  // Room / Safari: unlock audio on first gesture so sync play() can succeed.
  useEffect(() => {
    if (!roomCode) return;
    return armMediaGestureUnlock(() => videoRef.current, {
      shouldStayPaused: () => userPausedRef.current,
    });
  }, [roomCode]);

  useEffect(() => {
    queueMicrotask(() => setAutoSkipOpeningState(getAutoSkipOpening()));
  }, []);

  useEffect(() => {
    const onSeek = (ev: Event) => {
      const seconds = (ev as CustomEvent<{ seconds?: number }>).detail?.seconds;
      if (typeof seconds !== "number" || !Number.isFinite(seconds)) return;
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = Math.max(0, seconds);
      setCurrent(video.currentTime);
      reportRoomSyncRef.current(!video.paused, video.currentTime);
    };
    window.addEventListener("chetmedia:seek", onSeek);
    return () => window.removeEventListener("chetmedia:seek", onSeek);
  }, []);

  useEffect(() => {
    // Mobile: start with a clean frame (no chrome flash). Desktop: reveal as before.
    if (narrowPlayerRef.current) {
      setUiVisible(false);
      return () => {
        if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      };
    }
    revealUi();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [revealUi]);

  useEffect(() => {
    if (!epPickerOpen) {
      queueMicrotask(() => setEpMenuPos(null));
      return;
    }
    const placeMenu = () => {
      const trigger = epTriggerRef.current;
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const width = Math.min(0.78 * window.innerWidth, 240);
      const maxHeight = Math.min(0.55 * window.innerHeight, 360);
      let left = r.left + r.width / 2 - width / 2;
      if (left < 8) left = 8;
      if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
      // Prefer below the trigger; flip above only when not enough room under.
      const spaceBelow = window.innerHeight - r.bottom - 8;
      const top =
        spaceBelow >= Math.min(maxHeight, 180)
          ? r.bottom + 6
          : Math.max(8, r.top - maxHeight - 6);
      setEpMenuPos({ top, left, width, maxHeight });
    };
    placeMenu();
    // Defer outside-close so the opening click cannot immediately dismiss.
    const onPointer = (e: PointerEvent) => {
      const root = epPickerRef.current;
      const menu = epMenuRef.current;
      const t = e.target as Node;
      if (root?.contains(t) || menu?.contains(t)) return;
      setEpPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEpPickerOpen(false);
    };
    const onReposition = () => placeMenu();
    const listenTimer = window.setTimeout(() => {
      window.addEventListener("pointerdown", onPointer);
    }, 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    requestAnimationFrame(() => {
      epMenuRef.current
        ?.querySelector<HTMLElement>(".cm-ep-item.is-on")
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      window.clearTimeout(listenTimer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [epPickerOpen]);

  // Watch Party: same sync hook as /room (SSE + anchored state + drift correction).
  const roomIframe = Boolean(source && isIframe(source));
  const onRoomPayload = useCallback((data: RoomSyncPayload) => {
    const room = data.room as { hostId?: string | null; hostName?: string } | undefined;
    if (!room) return;
    const isHost = resolveClientIsHost({
      code: roomCode ?? "",
      hostId: room.hostId ?? null,
      hostName: String(room.hostName || ""),
      apiIsHost: Boolean(data.isHost),
    });
    roomIsHostRef.current = isHost;
    setRoomIsHost(isHost);
  }, [roomCode]);
  const onRoomRemote = useCallback(
    (st: { slug: string; episode: number }) => {
      // A9: follow the host to another episode / title.
      if (st.slug !== slugRef.current || st.episode !== episodeRef.current) {
        goToEpisodeRef.current(st.episode, { fromRoom: true, slug: st.slug });
      }
    },
    [],
  );
  const roomSync = useRoomSync({
    code: roomCode ?? "",
    isHost: roomIsHost,
    getVideo: () => videoRef.current,
    mediaKey: source?.hlsUrl ?? null,
    controlVideo: !roomIframe,
    onPayload: onRoomPayload,
    onRemoteState: onRoomRemote,
    enabled: Boolean(roomCode),
  });
  const roomState = roomSync.state;
  const roomReport = roomSync.report;

  // A8: guests play the provider/voice pinned by the host; quality stays local.
  useEffect(() => {
    if (!roomCode || roomIsHost || !roomState?.provider) return;
    const prov = roomState.provider;
    const voice = roomState.voice;
    queueMicrotask(() => {
      const pool = sources
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.provider === prov && !isIframe(s));
      if (!pool.length) {
        setRoomPinWarning("Источник хоста недоступен — играет другой");
        return;
      }
      setRoomPinWarning(null);
      const withVoice = voice ? pool.filter(({ s }) => voiceOf(s) === voice) : pool;
      const use = withVoice.length ? withVoice : pool;
      setActive((cur) => {
        if (use.some(({ i }) => i === cur)) return cur;
        const q = sources[cur]?.quality || 0;
        const best = [...use].sort(
          (a, b) => Math.abs((a.s.quality || 0) - q) - Math.abs((b.s.quality || 0) - q),
        )[0];
        return best ? best.i : cur;
      });
    });
  }, [roomCode, roomIsHost, roomState?.provider, roomState?.voice, sources]);

  // Host pins the chosen provider/voice for everyone.
  const lastPinnedRef = useRef("");
  useEffect(() => {
    if (!roomCode || !roomIsHost || !source?.provider || isIframe(source)) return;
    const key = `${source.provider}|${voiceOf(source)}`;
    if (lastPinnedRef.current === key) return;
    lastPinnedRef.current = key;
    if (roomState && roomState.provider === source.provider && (roomState.voice ?? "") === voiceOf(source)) {
      return;
    }
    void roomReport({ provider: source.provider, voice: voiceOf(source) });
  }, [roomCode, roomIsHost, source, roomState, roomReport]);

  useEffect(() => {
    return () => {
      if (inviteCopyTimer.current) window.clearTimeout(inviteCopyTimer.current);
      if (linkCopyTimer.current) window.clearTimeout(linkCopyTimer.current);
    };
  }, []);

  const copyWatchLink = useCallback(async () => {
    const video = videoRef.current;
    const t = video ? Math.floor(video.currentTime || 0) : 0;
    const url = new URL(window.location.href);
    url.searchParams.set("t", String(t));
    url.hash = "";
    const text = url.toString();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setLinkCopied(true);
    if (linkCopyTimer.current) window.clearTimeout(linkCopyTimer.current);
    linkCopyTimer.current = window.setTimeout(() => setLinkCopied(false), 1600);
  }, []);

  const copyRoomInvite = useCallback(async () => {
    if (!roomCode) return;
    const url = `${window.location.origin}/room/${roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setInviteCopied(true);
    if (inviteCopyTimer.current) window.clearTimeout(inviteCopyTimer.current);
    inviteCopyTimer.current = window.setTimeout(() => setInviteCopied(false), 1600);
  }, [roomCode]);

  const emptyState = useMemo(() => {
    if (sources.length) return null;
    const diag = diagnosePlayerEmpty({
      providersLoading,
      bridgeOk,
      episodesTotal,
      episode,
      hasSources: false,
      lastError: error,
    });
    return {
      eyebrow: diag.label,
      heading:
        diag.kind === "loading"
          ? "Ищем источники…"
          : diag.kind === "episode"
            ? `Серия ${episode} не играет`
            : "Почему не играет",
      body: diag.summary,
      tip: diag.tip || null,
      kind: diag.kind,
      code: null as string | null,
    };
  }, [sources.length, bridgeOk, episodesTotal, episode, providersLoading, error]);

  function seekFromClientX(clientX: number, el: HTMLElement) {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    if (spoilerSafeRef.current) {
      const block = Math.min(0.25, Math.max(0.03, spoilerBlockPctRef.current / 100));
      const maxRatio = 1 - block;
      if (ratio > maxRatio) {
        video.currentTime = maxRatio * duration;
        setCurrent(video.currentTime);
        setError("Антиспойлер: перемотка в конец ограничена");
        window.setTimeout(() => setError(null), 2200);
        return;
      }
    }
    video.currentTime = ratio * duration;
    setCurrent(video.currentTime);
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
      if (video) reportRoomSync(!video.paused, video.currentTime || 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    revealUi();
  }

  const progressPct = duration > 0 ? (current / duration) * 100 : 0;
  const bufferedPct = duration > 0 ? (buffered / duration) * 100 : 0;
  /** Mobile: chrome only when revealed (paused → light center play). Desktop: keep chrome while paused. */
  const chromeVisible =
    uiVisible || mobileSettingsOpen || (!narrowPlayer && paused);
  const showNextInBar = shouldShowNextEpisodeControl(
    current,
    duration,
    episode < episodesTotal,
  );
  const hasSource = Boolean(source?.hlsUrl);
  const providerName = source ? PROVIDER_LABEL[source.provider] || source.provider : "";

  if (!hasSource && emptyState) {
    return (
      <div className="page-wrap py-5 md:py-7">
        <div className="cm-watch-empty" role="status">
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={posterSrc(poster)} alt="" className="cm-watch-empty-poster" />
          ) : null}
          <div className="cm-watch-empty-veil" />
          <div className="cm-watch-empty-glow" aria-hidden />
          <div className="cm-watch-empty-body">
            <p className="cm-watch-empty-eyebrow">{emptyState.eyebrow}</p>
            <h1 className="cm-watch-empty-title">{title}</h1>
            <p className="cm-watch-empty-heading">{emptyState.heading}</p>
            <p className="cm-watch-empty-copy">{emptyState.body}</p>
            {emptyState.tip ? (
              <p className="cm-watch-empty-copy" style={{ opacity: 0.85 }}>
                {emptyState.tip}
              </p>
            ) : null}
            <button
              type="button"
              className="cm-watch-empty-link mt-2"
              onClick={() => setDiagMoreOpen((v) => !v)}
            >
              {diagMoreOpen ? "Скрыть детали" : "Ещё · почему не играет"}
            </button>
            {diagMoreOpen ? (
              <p className="cm-watch-empty-meta mt-2">
                Категория: {emptyState.kind === "cdn" ? "CDN / мост" : emptyState.kind === "match" ? "совпадение тайтла" : emptyState.kind === "token" ? "токен доступа" : emptyState.kind === "network" ? "сеть" : emptyState.kind === "episode" ? "серия у источника" : "поиск"}
                . Это человекочитаемый статус, не сырой лог.
              </p>
            ) : null}
            {emptyState.code ? (
              <code className="cm-watch-empty-code">{emptyState.code}</code>
            ) : null}

            {bridgeOk && resolveQuery?.title ? (
              <div className="cm-watch-empty-switch">
                <p className="cm-watch-empty-switch-label">{"Плеер"}</p>
                <div className="cm-watch-empty-players" role="group" aria-label="Плеер">
                  {EMPTY_STATE_PROVIDERS.map((p) => {
                    const on = emptyPreferProvider === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        className={`cm-watch-empty-player ${on ? "is-on" : ""}`}
                        disabled={providersLoading}
                        onClick={() => retryResolve(p)}
                      >
                        {PROVIDER_LABEL[p]}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost cm-watch-empty-retry"
                  disabled={providersLoading}
                  onClick={() => retryResolve()}
                >
                  {providersLoading ? "Ищем…" : "Искать снова"}
                </button>
              </div>
            ) : null}

            <div className="cm-watch-empty-actions">
              <Link href={`/anime/${slug}`} className="btn btn-primary">
                {"К тайтлу"}
              </Link>
              <Link href="/catalog" className="btn btn-ghost">
                {"Каталог"}
              </Link>
              <Link href="/schedule" className="cm-watch-empty-link">
                {"Расписание"}
              </Link>
            </div>
            {episodesTotal > 0 ? (
              <p className="cm-watch-empty-meta">
                {`Запрошена серия ${episode}`}
                {` · в релизе около ${episodesTotal}`}
              </p>
            ) : (
              <p className="cm-watch-empty-meta">{"Ни один источник не отдал серии"}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`page-wrap py-5 md:py-7 ${cinemaMode ? "cm-cinema-wrap" : ""}`}
    >
      {cinemaMode && poster ? (
        <div
          className="cm-cinema-ambient"
          aria-hidden
          style={{ backgroundImage: `url(${JSON.stringify(posterSrc(poster))})` }}
        />
      ) : null}
      <div
        className={`mb-4 flex flex-wrap items-end justify-between gap-3 ${
          cinemaMode ? "cm-cinema-chrome" : ""
        }`}
      >
        <div className="min-w-0">
          <p className="truncate text-sm text-[var(--muted)]">
            <Link href={`/anime/${slug}`} className="text-[var(--accent)] hover:underline">
              {title}
            </Link>
            <span className="text-white/30"> · </span>
            {"серия"} {episode}
            {episodesTotal ? ` / ${episodesTotal}` : ""}
          </p>
          <h1 className="font-logo text-2xl font-black tracking-tight md:text-[1.75rem]">{"Смотреть"}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 cm-watch-toolbar">
          {episode > 1 ? (
            <button
              type="button"
              className="cm-chip"
              onClick={() => goToEpisode(episode - 1)}
            >
              ← {episode - 1}
            </button>
          ) : null}
          {episodesTotal > 0 ? (
            <div className="cm-ep-picker" ref={epPickerRef}>
              <button
                type="button"
                ref={epTriggerRef}
                className="cm-chip cm-ep-trigger"
                aria-expanded={epPickerOpen}
                aria-haspopup="listbox"
                aria-label={`Серия ${episode} из ${episodesTotal}`}
                onClick={() => setEpPickerOpen((v) => !v)}
              >
                <span>{`Серия ${episode}`}</span>
                <span className="cm-ep-caret" aria-hidden>
                  ▾
                </span>
              </button>
              {epPickerOpen && epMenuPos && typeof document !== "undefined"
                ? createPortal(
                    <div
                      ref={epMenuRef}
                      className="cm-ep-menu"
                      role="listbox"
                      aria-label={"Выбор серии"}
                      style={{
                        top: epMenuPos.top,
                        left: epMenuPos.left,
                        width: epMenuPos.width,
                        maxHeight: epMenuPos.maxHeight,
                      }}
                    >
                      <p className="cm-ep-heading">{"Серии"}</p>
                      <div className="cm-ep-menu-scroll">
                        <div className="cm-ep-grid">
                          {Array.from({ length: episodesTotal }, (_, i) => i + 1).map((n) => {
                            const on = n === episode;
                            return (
                              <button
                                key={n}
                                type="button"
                                role="option"
                                aria-selected={on}
                                className={`cm-ep-item ${on ? "is-on" : ""}`}
                                onClick={() => {
                                  setEpPickerOpen(false);
                                  if (n !== episode) goToEpisode(n);
                                }}
                              >
                                {n}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>,
                    document.body,
                  )
                : null}
            </div>
          ) : null}
          {episode < episodesTotal ? (
            <button
              type="button"
              className={`cm-chip ${spoilerSafe ? "opacity-40 blur-[2px]" : ""}`}
              title={spoilerSafe ? "Антиспойлер: превью следующей серии скрыто" : undefined}
              onClick={() => goToEpisode(episode + 1, { fromNextEpisode: true })}
            >
              {spoilerSafe ? "··· →" : `${episode + 1} →`}
            </button>
          ) : null}
          {nextCountdown != null && episode < episodesTotal ? (
            <button
              type="button"
              className="cm-chip cm-chip-accent"
              onClick={() => goToEpisode(episode + 1, { fromNextEpisode: true })}
            >
              След. через {nextCountdown}с
            </button>
          ) : null}
          <Link
            href={`/anime/${slug}`}
            className="btn btn-ghost !px-3 !py-2 text-sm"
          >
            <span className="hidden sm:inline">{"На страницу тайтла"}</span>
            <span className="sm:hidden">{"К тайтлу"}</span>
          </Link>
          {roomCode ? (
            <>
              <Link href={`/room/${roomCode}`} className="cm-chip cm-chip-accent">
                {`Комната ${roomCode}`}
                {!roomIsHost ? " · гость" : " · хост"}
              </Link>
              {roomIframe ? (
                <span className="cm-chip" title="iframe-плеер не синхронизируется с комнатой">
                  ⚠ без синка (iframe)
                </span>
              ) : (
                <span className="cm-chip" title="Состояние синхронизации">
                  {roomSync.connection === "live" ? "●" : "◐"}
                  {!roomIsHost && !roomSync.hostOnline ? " хост офлайн" : ""}
                  {!roomIsHost && Math.abs(roomSync.driftSec) >= 1
                    ? ` ${roomSync.driftSec > 0 ? "+" : ""}${roomSync.driftSec.toFixed(1)}с`
                    : ""}
                </span>
              )}
              {roomPinWarning ? <span className="cm-chip">{roomPinWarning}</span> : null}
              {!roomIsHost && (roomSync.needsGesture || roomSync.localPaused) ? (
                <button
                  type="button"
                  className="cm-chip cm-chip-accent"
                  onClick={roomSync.needsGesture ? roomSync.joinNow : roomSync.syncToHost}
                >
                  {roomSync.needsGesture ? "Нажмите, чтобы присоединиться" : "Вернуться к хосту"}
                </button>
              ) : null}
              <button
                type="button"
                className="cm-chip"
                onClick={() => void copyRoomInvite()}
              >
                {inviteCopied ? "Скопировано" : "Ссылка"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="cm-chip"
                onClick={() => void copyWatchLink()}
              >
                {linkCopied ? "Скопировано" : "Копировать ссылку"}
              </button>
              <Link
                href={`/room/new?slug=${encodeURIComponent(slug)}&title=${encodeURIComponent(title)}&id=${shikimoriId}&episode=${episode}`}
                className="cm-chip cm-chip-accent"
              >
                Watch Party
              </Link>
            </>
          )}
        </div>
      </div>

      <div
        ref={shellRef}
        className={`cm-player ${uiVisible || paused || buffering ? "is-ui" : ""} ${isFs ? "is-fs" : ""} ${cinemaMode ? "is-cinema" : ""} ${cinemaMode && paused ? "is-theater-pause" : ""} ${compareSideBySide ? "is-compare" : ""} ${resumeOffer ? "has-resume" : ""} ${narrowPlayer ? "is-narrow" : ""}`}
        onMouseMove={revealUi}
        onTouchStart={revealUi}
        onMouseLeave={() => {
          if (!paused && !menuOpen && !resumeOffer && !mobileSettingsOpen) {
            setUiVisible(false);
          }
        }}
        onPointerDown={() => {
          closeMenus();
        }}
      >
        {cinemaMode ? <div className="cm-cinema-vignette" aria-hidden /> : null}
        {cinemaMode && paused ? (
          <div className="cm-theater-lights" aria-hidden />
        ) : null}
        {iframeMode ? (
          <iframe
            className="cm-player-video cm-player-iframe"
            src={source!.hlsUrl}
            title={`${title} · ${providerName}`}
            allow="autoplay; fullscreen; picture-in-picture"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
          />
        ) : (
          <div className={`cm-player-stage ${compareSideBySide ? "is-compare" : ""}`}>
            <div className="cm-player-pane" data-pane="a">
              {compareSideBySide ? (
                <span className="cm-compare-pane-label">A</span>
              ) : null}
              <video
                ref={videoRef}
                className="cm-player-video"
                playsInline
                preload="auto"
                poster={poster || undefined}
                disableRemotePlayback={false}
                onClick={togglePause}
                onDoubleClick={toggleFs}
              />
            </div>
            {compareSideBySide ? (
              <div className="cm-player-pane" data-pane="b">
                <span className="cm-compare-pane-label">B</span>
                <video
                  ref={compareVideoRef}
                  className="cm-player-video cm-player-video-compare"
                  playsInline
                  preload="auto"
                  muted={compareAudioFocus !== "b"}
                  onClick={() => setCompareFocus("b")}
                />
              </div>
            ) : null}
          </div>
        )}

        <div className="cm-player-gradient" />

        {iframeMode ? (
          <p className="cm-iframe-badge" title={"Прямой поток недоступен — ads в iframe не блокируются полностью"}>
            {`${providerName} · iframe (запасной)`}
          </p>
        ) : null}

        {!iframeMode && buffering ? (
          <div className="cm-player-loading" aria-live="polite" aria-busy="true">
            <div className="cm-player-loading-inner">
              <span className="cm-spinner" />
              <span className="cm-player-loading-label">Загрузка…</span>
            </div>
          </div>
        ) : null}

        {!iframeMode && !buffering && paused && !resumeOffer ? (
          <button
            type="button"
            className="cm-center-play"
            onClick={togglePause}
            aria-label={"Смотреть"}
          >
            <PlayIcon />
          </button>
        ) : null}

        {/* Thin progress while chrome is hidden (mobile clean frame). */}
        {!iframeMode && narrowPlayer && !chromeVisible && !resumeOffer ? (
          <div className="cm-seek-slim" aria-hidden>
            <div className="cm-seek-slim-fill" style={{ width: `${progressPct}%` }} />
          </div>
        ) : null}

        {!iframeMode && showOp ? (
          <button
            type="button"
            className={`cm-skip cm-skip-op ${hasOpeningMeta ? "" : "is-fallback"}`}
            onClick={skipOpening}
            title={"Пропустить Опенинг (S)"}
          >{"Пропустить Опенинг"}</button>
        ) : null}
        {!iframeMode && showEd ? (
          <button type="button" className="cm-skip cm-skip-ed" onClick={skipEnding}>
            {episode < episodesTotal ? "Следующая серия" : "К концу"}
          </button>
        ) : null}
        {!iframeMode && showEndedCard && episode < episodesTotal ? (
          <button
            type="button"
            className="cm-skip cm-skip-next"
            onClick={() => {
              autoNextArmedRef.current = false;
              goToEpisode(episode + 1, { fromNextEpisode: true });
            }}
          >
            Следующая серия
          </button>
        ) : null}

        {resumeOffer ? (
          <ResumeWatchPrompt
            offer={resumeOffer}
            onContinue={onResumeContinue}
            onDismiss={onResumeDismiss}
          />
        ) : null}

        {!iframeMode ? (
        <>
        <div
          className={`cm-player-controls ${chromeVisible ? "is-on" : ""}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="cm-seek" onPointerDown={onSeekPointerDown}>
            <div className="cm-seek-buf" style={{ width: `${bufferedPct}%` }} />
            <div className="cm-seek-fill" style={{ width: `${progressPct}%` }} />
            {duration > 0 && hasOpeningMeta
              ? (() => {
                  const opEnd =
                    openingStopOf(source?.opening) ??
                    (crowdOpeningEnd && crowdOpeningEnd > 0 ? crowdOpeningEnd : null);
                  if (opEnd == null || opEnd <= 0) return null;
                  const left = Math.min(100, Math.max(0, (opEnd / duration) * 100));
                  return (
                    <span
                      className="cm-seek-mark cm-seek-mark-op"
                      style={{ left: `${left}%` }}
                      title="Конец OP"
                    />
                  );
                })()
              : null}
            {duration > 0 && endingStartMeta
              ? (
                  <span
                    className="cm-seek-mark cm-seek-mark-ed"
                    style={{
                      left: `${Math.min(100, Math.max(0, (endingStartMeta / duration) * 100))}%`,
                    }}
                    title="Начало ED"
                  />
                )
              : null}
            <div className="cm-seek-thumb" style={{ left: `${progressPct}%` }} />
          </div>

          <div className="cm-bar">
            <div className="cm-bar-left">
              <button type="button" className="cm-icon" onClick={togglePause} aria-label={paused ? "Смотреть" : "Пауза"}>
                {paused ? <PlayIcon /> : <PauseIcon />}
              </button>
              <span className="cm-time">
                {formatTime(current)}
                <span className="cm-time-sep">/</span>
                {formatTime(duration)}
              </span>
            </div>

            <div className="cm-bar-right">
              <div className="cm-bar-end">
              {/* Same seek as overlay; only while in OP range — do not linger past OP. */}
              {showOp ? (
                <button
                  type="button"
                  className="cm-skip-bar"
                  onClick={skipOpening}
                  title={"Пропустить Опенинг (S)"}
                >{"Пропустить Опенинг"}</button>
              ) : null}

              {/* Early next-ep (~7 min left); left of volume. Hidden when no next ep. */}
              {showNextInBar ? (
                <button
                  type="button"
                  className="cm-skip-bar"
                  onClick={() => goToEpisode(episode + 1, { fromNextEpisode: true })}
                  title={"Следующая серия (N)"}
                >
                  Следующая серия
                </button>
              ) : null}

              <div className="cm-vol">
                <button type="button" className="cm-icon" onClick={toggleMute} aria-label={"Звук"}>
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
                  aria-label={"Громкость"}
                />
              </div>

              <button
                type="button"
                className={`cm-bar-settings-toggle ${mobileSettingsOpen ? "is-on" : ""}`}
                aria-label="Настройки"
                aria-expanded={mobileSettingsOpen}
                title="Настройки"
                onClick={(e) => {
                  e.stopPropagation();
                  if (mobileSettingsOpen) closeMobileSettings();
                  else openMobileSettings();
                }}
              >
                <SettingsIcon />
              </button>
              <button
                type="button"
                className={`cm-bar-tools-toggle ${mobileToolsOpen ? "is-on" : ""}`}
                aria-label="Ещё"
                aria-expanded={mobileToolsOpen}
                title="Ещё"
                onClick={(e) => {
                  e.stopPropagation();
                  if (mobileSettingsOpen) closeMobileSettings();
                  setMobileToolsOpen((v) => !v);
                  revealUi();
                }}
              >
                ⋯
              </button>
              <button
                type="button"
                className="cm-icon cm-bar-fs"
                onClick={toggleFs}
                aria-label={"Полный экран"}
              >
                {isFs ? <ExitFsIcon /> : <FsIcon />}
              </button>
              </div>

              {(() => {
                const settingsPanel = (
              <div className="cm-sels">
                <div className="cm-player-sheet-head">
                  <p className="cm-player-sheet-title">Настройки</p>
                  <button
                    type="button"
                    className="cm-player-sheet-close"
                    aria-label="Закрыть"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeMobileSettings();
                    }}
                  >
                    ✕
                  </button>
                </div>
                {showPlayerMenu ? (
                  <div className="cm-quality">
                    <button
                      type="button"
                      className="cm-q-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMenu("player");
                      }}
                      aria-expanded={menuOpen === "player"}
                      title={"Плеер"}
                      disabled={providersLoading && !source}
                    >
                      <span className="cm-q-caption">{"Плеер"}</span>
                      <span className="cm-q-value">
                        {providersLoading && !loadedProviders.includes(activeProvider)
                          ? "…"
                          : PROVIDER_LABEL[activeProvider] || activeProvider}
                      </span>
                    </button>
                    {menuOpen === "player" ? (
                      <div className="cm-q-menu cm-q-menu-wide" role="menu">
                        <p className="cm-q-heading">{"Плеер"}</p>
                        {providers.map((p) => {
                          const on = p === activeProvider;
                          const loaded = loadedProviders.includes(p);
                          const trust = trustByProvider.get(p);
                          return (
                            <button
                              key={p}
                              type="button"
                              role="menuitemradio"
                              aria-checked={on}
                              className={`cm-q-item ${on ? "is-on" : ""} ${
                                preferNativeSources &&
                                !sources.some((s) => s.provider === p && !isIframe(s))
                                  ? "cm-chip-iframe-fallback"
                                  : ""
                              }`}
                              disabled={providersLoading && !loaded && emptyPreferProvider === p}
                              onClick={() => changeProvider(p)}
                            >
                              <span className="inline-flex items-center gap-2">
                                {PROVIDER_LABEL[p] || p}
                                {!loaded ? " · поиск" : ""}
                                {trust ? (
                                  <SourceTrustBadge level={trust.level} uptime={trust.uptime} />
                                ) : null}
                              </span>
                              {on ? <span className="cm-q-check">✓</span> : null}
                            </button>
                          );
                        })}
                        <div className="my-1 border-t border-white/10" />
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={autoSkipOpening}
                          disabled={!hasOpeningMeta}
                          title={!hasOpeningMeta ? "Нет меток пропуска для этого эпизода" : undefined}
                          className={`cm-q-item ${autoSkipOpening ? "is-on" : ""} ${!hasOpeningMeta ? "is-disabled" : ""}`}
                          onClick={() => {
                            if (!hasOpeningMeta) return;
                            const next = !autoSkipOpening;
                            setAutoSkipOpeningState(next);
                            setAutoSkipOpening(next);
                            autoSkipDoneRef.current = false;
                            closeMenus();
                            revealUi();
                          }}
                        >
                          <span>Авто-пропуск опенинга</span>
                          {autoSkipOpening && hasOpeningMeta ? <span className="cm-q-check">✓</span> : null}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {showDubChip ? (
                  <div className="cm-quality">
                    {showDubMenu ? (
                      <button
                        type="button"
                        className="cm-q-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMenu("dub");
                        }}
                        aria-expanded={menuOpen === "dub"}
                        title={"Озвучка"}
                      >
                        <span className="cm-q-caption">{"Озвучка"}</span>
                        <span className="cm-q-value">{activeDub || "—"}</span>
                      </button>
                    ) : (
                      <span className="cm-q-btn" title={"Озвучка"} aria-disabled="true">
                        <span className="cm-q-caption">{"Озвучка"}</span>
                        <span className="cm-q-value">{activeDub || dubs[0] || "—"}</span>
                      </span>
                    )}
                    {showDubMenu && menuOpen === "dub" ? (
                      <div className="cm-q-menu cm-q-menu-wide" role="menu">
                        <p className="cm-q-heading">{"Озвучка"}</p>
                        {dubs.map((d) => {
                          const on = d === activeDub;
                          return (
                            <button
                              key={d}
                              type="button"
                              role="menuitemradio"
                              aria-checked={on}
                              className={`cm-q-item ${on ? "is-on" : ""}`}
                              onClick={() => changeDub(d)}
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
                    {showQualityMenu ? (
                      <button
                        type="button"
                        className="cm-q-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMenu("quality");
                        }}
                        aria-expanded={menuOpen === "quality"}
                        title={"Качество"}
                      >
                        <span className="cm-q-caption">{"Качество"}</span>
                        <span className="cm-q-value">{qualityLabel}</span>
                      </button>
                    ) : (
                      <span className="cm-q-btn" title={"Качество"} aria-disabled="true">
                        <span className="cm-q-caption">{"Качество"}</span>
                        <span className="cm-q-value">{qualityLabel}</span>
                      </span>
                    )}
                    {showQualityMenu && menuOpen === "quality" ? (
                      <div className="cm-q-menu" role="menu">
                        <p className="cm-q-heading">{"Качество"}</p>
                        {useHlsQualityMenu ? (
                          <>
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={hlsLevelId < 0}
                              className={`cm-q-item ${hlsLevelId < 0 ? "is-on" : ""}`}
                              onClick={() => applyHlsLevel(-1)}
                            >
                              <span>{"Авто"}</span>
                              {hlsLevelId < 0 ? <span className="cm-q-check">✓</span> : null}
                            </button>
                            {[...hlsLevels]
                              .sort((a, b) => b.height - a.height)
                              .map((level) => {
                                const on = level.id === hlsLevelId;
                                return (
                                  <button
                                    key={`hls-${level.id}-${level.height}`}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={on}
                                    className={`cm-q-item ${on ? "is-on" : ""}`}
                                    onClick={() => applyHlsLevel(level.id)}
                                  >
                                    <span>{`${level.height}p`}</span>
                                    {on ? <span className="cm-q-check">✓</span> : null}
                                  </button>
                                );
                              })}
                          </>
                        ) : (
                          qualityOptions.map(({ s, i }) => {
                            const on = i === active;
                            return (
                              <button
                                key={`${s.provider}-${s.quality}-${s.type}-${i}`}
                                type="button"
                                role="menuitemradio"
                                aria-checked={on}
                                className={`cm-q-item ${on ? "is-on" : ""}`}
                                onClick={() => changeSource(i)}
                              >
                                <span>
                                  {s.quality ? `${s.quality}p` : s.label || "Источник"}
                                </span>
                                {on ? <span className="cm-q-check">✓</span> : null}
                              </button>
                            );
                          })
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {showSubsMenu ? (
                  <div className="cm-quality">
                    <button
                      type="button"
                      className="cm-q-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMenu("subs");
                      }}
                      aria-expanded={menuOpen === "subs"}
                      title={"Субтитры"}
                    >
                      <span className="cm-q-caption">{"Субтитры"}</span>
                      <span className="cm-q-value">{subsLabel}</span>
                    </button>
                    {menuOpen === "subs" ? (
                      <div className="cm-q-menu" role="menu">
                        <p className="cm-q-heading">{"Субтитры"}</p>
                        {subtitleTracks.length ? (
                          <>
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={subtitleTrack < 0 || !subsEnabled}
                              className={`cm-q-item ${subtitleTrack < 0 || !subsEnabled ? "is-on" : ""}`}
                              onClick={() => applySubtitleTrack(-1)}
                            >
                              <span>{"Выкл"}</span>
                              {subtitleTrack < 0 || !subsEnabled ? (
                                <span className="cm-q-check">✓</span>
                              ) : null}
                            </button>
                            {subtitleTracks.map((track) => {
                              const on = subsEnabled && track.id === subtitleTrack;
                              return (
                                <button
                                  key={track.id}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={on}
                                  className={`cm-q-item ${on ? "is-on" : ""}`}
                                  onClick={() => applySubtitleTrack(track.id)}
                                >
                                  <span>{track.label}</span>
                                  {on ? <span className="cm-q-check">✓</span> : null}
                                </button>
                              );
                            })}
                          </>
                        ) : (
                          <p className="cm-q-empty px-3 py-2 text-xs text-[var(--muted)]">
                            В этом потоке нет дорожек субтитров
                          </p>
                        )}
                        <p className="cm-q-heading">{"Размер"}</p>
                        {SUBTITLE_FONT_SIZES.map((size) => {
                          const labels: Record<SubtitleFontSize, string> = {
                            sm: "Маленький",
                            md: "Обычный",
                            lg: "Крупный",
                          };
                          const on = size === subsFont;
                          return (
                            <button
                              key={size}
                              type="button"
                              role="menuitemradio"
                              aria-checked={on}
                              className={`cm-q-item ${on ? "is-on" : ""}`}
                              onClick={() => applySubtitleFont(size)}
                            >
                              <span>{labels[size]}</span>
                              {on ? <span className="cm-q-check">✓</span> : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="cm-quality">
                  <button
                    type="button"
                    className="cm-q-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleMenu("speed");
                    }}
                    aria-expanded={menuOpen === "speed"}
                    aria-haspopup="menu"
                    title={"Скорость воспроизведения"}
                  >
                    <span className="cm-q-caption">{"Скорость"}</span>
                    <span className="cm-q-value">{formatPlaybackRate(playbackRate)}</span>
                  </button>
                  {menuOpen === "speed" ? (
                    <div className="cm-q-menu" role="menu">
                      <p className="cm-q-heading">{"Скорость"}</p>
                      {PLAYBACK_RATES.map((rate) => {
                        const on = rate === playbackRate;
                        return (
                          <button
                            key={rate}
                            type="button"
                            role="menuitemradio"
                            aria-checked={on}
                            className={`cm-q-item ${on ? "is-on" : ""}`}
                            onClick={() => applyPlaybackRate(rate)}
                          >
                            <span>{formatPlaybackRate(rate)}</span>
                            {on ? <span className="cm-q-check">✓</span> : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
                );
                if (narrowPlayer && typeof document !== "undefined") {
                  return createPortal(
                    <>
                      <button
                        type="button"
                        className={`cm-player-sheet-scrim ${mobileSettingsOpen ? "is-open" : ""}`}
                        aria-label="Закрыть настройки"
                        aria-hidden={!mobileSettingsOpen}
                        tabIndex={mobileSettingsOpen ? 0 : -1}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          closeMobileSettings();
                        }}
                      />
                      <div
                        className={`cm-player-settings-sheet ${mobileSettingsOpen ? "is-open" : ""}`}
                        role="dialog"
                        aria-label="Настройки"
                        aria-modal={mobileSettingsOpen}
                        aria-hidden={!mobileSettingsOpen}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        {settingsPanel}
                      </div>
                    </>,
                    document.body,
                  );
                }
                return settingsPanel;
              })()}

              <div className={`cm-bar-extra ${mobileToolsOpen ? "is-open" : ""}`}>
              {pipSupported ? (
                <button
                  type="button"
                  className={`cm-icon ${pipActive ? "is-active" : ""}`}
                  onClick={() => void togglePip()}
                  aria-label={
                    pipActive
                      ? "Закрыть картинку в картинке"
                      : "Картинка в картинке"
                  }
                  aria-pressed={pipActive}
                  title={
                    pipActive
                      ? "Закрыть окно («В окне»)"
                      : "В окне — картинка в картинке"
                  }
                >
                  <PipIcon />
                </button>
              ) : null}

              {!iframeMode && (castSupported || airplayAvailable) ? (
                <button
                  type="button"
                  className="cm-icon"
                  disabled={castBusy || !source?.hlsUrl}
                  onClick={() => void onCastClick()}
                  aria-label={airplayAvailable ? "AirPlay" : "Chromecast"}
                  title={
                    airplayAvailable
                      ? "AirPlay"
                      : castHint || "Транслировать на ТВ (Chromecast)"
                  }
                >
                  <CastIcon />
                </button>
              ) : null}

              {showDownloadCta && !iframeMode ? (
                <button
                  type="button"
                  className={`cm-icon ${offlineSaved ? "is-active" : ""}`}
                  disabled={downloadBusy || !source?.hlsUrl}
                  onClick={() => void onDownloadClick()}
                  aria-label="Скачать серию"
                  title={
                    offlineSaved
                      ? "Удалить офлайн-копию"
                      : "Скачать серию (только PWA)"
                  }
                >
                  <DownloadIcon />
                </button>
              ) : null}

              <button
                type="button"
                className={`cm-icon ${hotkeysHelpOpen ? "is-active" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setHotkeysHelpOpen((v) => !v);
                }}
                aria-label="Горячие клавиши"
                title="Горячие клавиши (?)"
              >
                <HelpIcon />
              </button>

              <button
                type="button"
                className={`cm-icon ${cinemaMode ? "is-active" : ""}`}
                onClick={() => void toggleCinema()}
                aria-label="Cinema Mode"
                title={
                  roomCode && !roomIsHost
                    ? "Cinema Mode управляет хост"
                    : cinemaMode
                      ? "Выйти из Cinema Mode"
                      : "Cinema Mode"
                }
                disabled={Boolean(roomCode && !roomIsHost)}
              >
                <CinemaIcon />
              </button>
              <button
                type="button"
                className="cm-icon"
                onClick={() => openWatchStamp()}
                aria-label="Watch stamp"
                title="Карточка «я досмотрел»"
              >
                <StampIcon />
              </button>
              </div>
            </div>
          </div>
        </div>
        </>
        ) : showPlayerMenu || showDubChip || qualityOptions.length > 1 ? (
          <div className="cm-iframe-sources" onPointerDown={(e) => e.stopPropagation()}>
            {showPlayerMenu
              ? providers.map((p) => {
                  const on = p === activeProvider;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`cm-chip ${on ? "cm-chip-accent" : ""} ${
                        preferNativeSources &&
                        !sources.some((s) => s.provider === p && !isIframe(s))
                          ? "cm-chip-iframe-fallback"
                          : ""
                      }`}
                      disabled={providersLoading && emptyPreferProvider === p}
                      onClick={() => changeProvider(p)}
                    >
                      {PROVIDER_LABEL[p] || p}
                      {!loadedProviders.includes(p) ? "…" : ""}
                    </button>
                  );
                })
              : null}
            {showDubChip
              ? dubs.map((d) => {
                  const on = d === activeDub;
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`cm-chip ${on ? "cm-chip-accent" : ""}`}
                      onClick={() => changeDub(d)}
                      disabled={!showDubMenu}
                    >
                      {d}
                    </button>
                  );
                })
              : null}
            {!showPlayerMenu && !showDubChip
              ? qualityOptions.map(({ s, i }) => {
                  const on = i === active;
                  return (
                    <button
                      key={`${s.provider}-${i}`}
                      type="button"
                      className={`cm-chip ${on ? "cm-chip-accent" : ""}`}
                      onClick={() => changeSource(i)}
                    >
                      {s.quality ? `${s.quality}p` : s.label}
                    </button>
                  );
                })
              : null}
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[var(--danger)]">{error}</p>
          <button
            type="button"
            className="btn btn-primary shrink-0 !rounded-xl text-sm"
            onClick={() => tryOtherSource()}
          >
            Другой источник
          </button>
        </div>
      ) : null}

      <SourceCompareBar
        sources={sources}
        activeIndex={active}
        compareBIndex={compareBIndex}
        compareMode={compareMode}
        trustByProvider={trustByProvider}
        audioFocus={compareAudioFocus}
        onToggleCompare={() => {
          setCompareMode((v) => {
            const next = !v;
            if (!next) {
              setCompareBIndex(null);
              setCompareAudioFocus("a");
              const primary = videoRef.current;
              if (primary) primary.muted = muted;
            } else if (compareBIndex == null) {
              const alt = sources.findIndex(
                (s, i) => i !== active && !isIframe(s) && s.hlsUrl !== source?.hlsUrl,
              );
              if (alt >= 0) setCompareBIndex(alt);
            }
            return next;
          });
        }}
        onPickB={(idx) => setCompareBIndex(idx)}
        onFlip={flipCompareSources}
        onFocusPane={setCompareFocus}
      />

      {castHint ? (
        <p className="mt-2 text-sm text-[var(--muted)]">{castHint}</p>
      ) : null}
      {downloadHint ? (
        <p className="mt-2 text-sm text-[var(--muted)]">{downloadHint}</p>
      ) : null}

      {hotkeysHelpOpen ? (
        <div
          className="cm-hotkeys-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Горячие клавиши"
          onClick={() => setHotkeysHelpOpen(false)}
        >
          <div
            className="cm-hotkeys-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="font-logo text-lg font-bold">Горячие клавиши</h3>
              <button
                type="button"
                className="btn btn-ghost !rounded-lg px-2 py-1 text-sm"
                onClick={() => setHotkeysHelpOpen(false)}
              >
                Закрыть
              </button>
            </div>
            <div className="cm-hotkeys cm-hotkeys-in-overlay" aria-label="Список клавиш">
              {(
                [
                  { keys: "Space / K", label: "пауза / play" },
                  { keys: "J / ←", label: "назад 10с / 5с" },
                  { keys: "L / →", label: "вперёд 10с / 5с" },
                  { keys: ", / .", label: "медленнее / быстрее" },
                  { keys: "M", label: "без звука" },
                  { keys: "F", label: "полный экран" },
                  { keys: "↑ / ↓", label: "громкость" },
                  { keys: "S", label: "пропуск опенинга" },
                  { keys: "N / P", label: "след. / пред. серия" },
                  { keys: "?", label: "эта справка" },
                ] as const
              ).map(({ keys, label }) => (
                <span key={keys} className="cm-hotkey">
                  <kbd className="cm-kbd">{keys}</kbd>
                  <span className="cm-hotkey-label">{label}</span>
                </span>
              ))}
              {roomCode ? (
                <span className="cm-hotkeys-note">{`комната ${roomCode}`}</span>
              ) : null}
              {cinemaMode ? (
                <span className="cm-hotkeys-note">cinema</span>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <WatchStampModal
        open={stampOpen}
        payload={stampPayload}
        onClose={() => setStampOpen(false)}
      />
    </div>
  );
}

function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path
        strokeLinecap="round"
        d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"
      />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5.14v13.72L19 12 8 5.14z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M7 5h3v14H7V5zm7 0h3v14h-3V5z" />
    </svg>
  );
}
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
function FsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
    </svg>
  );
}
function CinemaIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 6V4M17 6V4M8 18v2M16 18v2" strokeLinecap="round" />
    </svg>
  );
}
function PipIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <rect x="11" y="11" width="9" height="7" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
function CastIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M3 17.5A2.5 2.5 0 0 0 5.5 20H6" strokeLinecap="round" />
      <path d="M3 13a7 7 0 0 1 7 7" strokeLinecap="round" />
      <path d="M3 9a11 11 0 0 1 11 11" strokeLinecap="round" />
      <path d="M7 4h13a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-5" strokeLinecap="round" />
    </svg>
  );
}
function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M12 4v11" strokeLinecap="round" />
      <path d="M7 11l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 20h14" strokeLinecap="round" />
    </svg>
  );
}
function HelpIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.25c-.7.4-1.1.9-1.1 1.75" strokeLinecap="round" />
      <circle cx="12" cy="17" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}
function StampIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" strokeLinecap="round" />
    </svg>
  );
}
function ExitFsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5" />
    </svg>
  );
}
