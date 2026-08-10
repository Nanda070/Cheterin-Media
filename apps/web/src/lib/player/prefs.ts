import type { StreamProvider } from "@/lib/anicli/client";

const PROVIDER_KEY = "chetmedia.player.provider";
const VOICE_KEY = "chetmedia.player.voice";
const QUALITY_KEY = "chetmedia.player.quality";
const AUTO_SKIP_OP_KEY = "chetmedia.player.autoSkipOp";

const STREAM_PROVIDERS: readonly StreamProvider[] = [
  "anilibria",
  "alloha",
  "collaps",
  "kodik",
  "animevost",
];

function canUseStorage() {
  return typeof window !== "undefined";
}

export function isStreamProvider(value: string): value is StreamProvider {
  return (STREAM_PROVIDERS as readonly string[]).includes(value);
}

/** Saved stream provider id (e.g. anilibria, kodik); null when unset/invalid. */
export function getPlayerProvider(): StreamProvider | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(PROVIDER_KEY);
    if (raw == null) return null;
    const v = raw.trim();
    return v && isStreamProvider(v) ? v : null;
  } catch {
    return null;
  }
}

/** Saved dub / озвучка label (voiceLabel or translation); null when unset. */
export function getPlayerVoice(): string | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(VOICE_KEY);
    if (raw == null) return null;
    const v = raw.trim();
    return v || null;
  } catch {
    return null;
  }
}

/** Saved preferred quality (e.g. 720); null when unset. */
export function getPlayerQuality(): number | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(QUALITY_KEY);
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  } catch {
    return null;
  }
}

export function setPlayerProvider(provider: StreamProvider) {
  if (!canUseStorage()) return;
  try {
    const v = provider.trim();
    if (!v || !isStreamProvider(v)) return;
    localStorage.setItem(PROVIDER_KEY, v);
  } catch {
    /* ignore quota / private mode */
  }
}

export function setPlayerVoice(voice: string) {
  if (!canUseStorage()) return;
  try {
    const v = voice.trim();
    if (!v) return;
    localStorage.setItem(VOICE_KEY, v);
  } catch {
    /* ignore quota / private mode */
  }
}

export function setPlayerQuality(quality: number) {
  if (!canUseStorage()) return;
  try {
    if (!Number.isFinite(quality) || quality <= 0) return;
    localStorage.setItem(QUALITY_KEY, String(Math.round(quality)));
  } catch {
    /* ignore quota / private mode */
  }
}

/** Auto-skip opening when metadata is present. */
export function getAutoSkipOpening(): boolean {
  if (!canUseStorage()) return false;
  try {
    return localStorage.getItem(AUTO_SKIP_OP_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAutoSkipOpening(enabled: boolean) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(AUTO_SKIP_OP_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
}

const CINEMA_KEY = "chetmedia.player.cinema";
const SPEED_KEY = "chetmedia.player.speed";

export const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 1.75, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

function isPlaybackRate(value: number): value is PlaybackRate {
  return (PLAYBACK_RATES as readonly number[]).includes(value);
}

/** Persist cinema / theater preference (solo watch). Rooms override via host sync. */
export function getCinemaModePref(): boolean {
  if (!canUseStorage()) return false;
  try {
    return localStorage.getItem(CINEMA_KEY) === "1";
  } catch {
    return false;
  }
}

export function setCinemaModePref(enabled: boolean) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(CINEMA_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Local-only playback speed (not synced in rooms). Default 1. */
export function getPlaybackRate(): PlaybackRate {
  if (!canUseStorage()) return 1;
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    if (raw == null) return 1;
    const n = Number(raw);
    return Number.isFinite(n) && isPlaybackRate(n) ? n : 1;
  } catch {
    return 1;
  }
}

export function setPlaybackRatePref(rate: number) {
  if (!canUseStorage()) return;
  try {
    if (!isPlaybackRate(rate)) return;
    localStorage.setItem(SPEED_KEY, String(rate));
  } catch {
    /* ignore */
  }
}

const SUBS_ENABLED_KEY = "chetmedia.player.subsEnabled";
const SUBS_FONT_KEY = "chetmedia.player.subsFont";

export const SUBTITLE_FONT_SIZES = ["sm", "md", "lg"] as const;
export type SubtitleFontSize = (typeof SUBTITLE_FONT_SIZES)[number];

export const SUBTITLE_FONT_SCALE: Record<SubtitleFontSize, number> = {
  sm: 0.85,
  md: 1,
  lg: 1.3,
};

function isSubtitleFontSize(value: string): value is SubtitleFontSize {
  return (SUBTITLE_FONT_SIZES as readonly string[]).includes(value);
}

/** Whether subtitles should be shown when tracks exist. Default true. */
export function getSubtitlesEnabled(): boolean {
  if (!canUseStorage()) return true;
  try {
    const raw = localStorage.getItem(SUBS_ENABLED_KEY);
    if (raw == null) return true;
    return raw !== "0";
  } catch {
    return true;
  }
}

export function setSubtitlesEnabled(enabled: boolean) {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(SUBS_ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/** Subtitle cue font size preference. Default medium. */
export function getSubtitleFontSize(): SubtitleFontSize {
  if (!canUseStorage()) return "md";
  try {
    const raw = localStorage.getItem(SUBS_FONT_KEY);
    if (raw && isSubtitleFontSize(raw)) return raw;
    return "md";
  } catch {
    return "md";
  }
}

export function setSubtitleFontSize(size: SubtitleFontSize) {
  if (!canUseStorage()) return;
  try {
    if (!isSubtitleFontSize(size)) return;
    localStorage.setItem(SUBS_FONT_KEY, size);
  } catch {
    /* ignore */
  }
}
