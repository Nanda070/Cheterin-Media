/**
 * Best-effort Chromecast (Web Sender) + AirPlay helpers.
 * Never throws into the UI — callers treat failures as «недоступно».
 */

type CastMediaSession = {
  loadMedia: (request: unknown) => Promise<unknown>;
};

type CastSession = {
  loadMedia: (request: unknown) => Promise<unknown>;
  getMediaSession?: () => CastMediaSession | null;
};

type CastContext = {
  getCurrentSession: () => CastSession | null;
  requestSession: () => Promise<void>;
  setOptions: (opts: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    cast?: {
      framework?: {
        CastContext: { getInstance: () => CastContext };
        CastContextEventType: { CAST_STATE_CHANGED: string };
        CastState: { NO_DEVICES_AVAILABLE: string; NOT_CONNECTED: string; CONNECTING: string; CONNECTED: string };
        SessionRequest?: new (appId: string) => unknown;
      };
    };
    chrome?: {
      cast?: {
        media?: {
          MediaInfo: new (contentId: string, contentType: string) => {
            streamType?: string;
            metadata?: unknown;
          };
          LoadRequest: new (mediaInfo: unknown) => unknown;
          GenericMediaMetadata: new () => { title?: string; images?: { url: string }[] };
          StreamType?: { BUFFERED: string; LIVE: string };
        };
        AutoJoinPolicy?: { ORIGIN_SCOPED: string };
      };
    };
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
  }
}

const CAST_SDK =
  "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

let castSdkPromise: Promise<boolean> | null = null;
let castReady = false;

function contentTypeForUrl(url: string): string {
  if (/\.m3u8(\?|$)/i.test(url) || url.includes("/api/proxy/hls")) {
    return "application/x-mpegURL";
  }
  if (/\.mp4(\?|$)/i.test(url)) return "video/mp4";
  if (/\.webm(\?|$)/i.test(url)) return "video/webm";
  return "application/x-mpegURL";
}

export function loadCastSdk(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (castReady && window.cast?.framework) return Promise.resolve(true);
  if (castSdkPromise) return castSdkPromise;

  castSdkPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const prev = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = (available) => {
      try {
        prev?.(available);
      } catch {
        /* ignore */
      }
      if (!available || !window.cast?.framework) {
        finish(false);
        return;
      }
      try {
        const ctx = window.cast.framework.CastContext.getInstance();
        const appId =
          (
            window.chrome as
              | { cast?: { media?: { DEFAULT_MEDIA_RECEIVER_APP_ID?: string } } }
              | undefined
          )?.cast?.media?.DEFAULT_MEDIA_RECEIVER_APP_ID || "CC1AD845";
        ctx.setOptions({
          receiverApplicationId: appId,
          autoJoinPolicy:
            window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED || "origin_scoped",
        });
        castReady = true;
        finish(true);
      } catch {
        finish(false);
      }
    };

    if (window.cast?.framework) {
      window.__onGCastApiAvailable(true);
      return;
    }

    if (!document.querySelector(`script[src="${CAST_SDK}"]`)) {
      const script = document.createElement("script");
      script.src = CAST_SDK;
      script.async = true;
      script.onerror = () => finish(false);
      document.head.appendChild(script);
    }

    // Safety timeout — Cast API never fires on unsupported browsers.
    window.setTimeout(() => {
      if (!castReady) finish(false);
    }, 8000);
  });

  return castSdkPromise;
}

export function isChromecastLikelyAvailable(): boolean {
  if (typeof window === "undefined") return false;
  // Chromecast Web Sender is Chrome/Edge desktop (and some Android Chrome).
  const ua = navigator.userAgent || "";
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return false;
  return /Chrome|Edg|Chromium/i.test(ua) && !/Mobile Safari/i.test(ua);
}

export type CastResult =
  | { ok: true }
  | { ok: false; reason: string };

/** Cast current media URL to a Chromecast session (best-effort). */
export async function castMediaUrl(opts: {
  url: string;
  title?: string;
  poster?: string | null;
}): Promise<CastResult> {
  try {
    const ready = await loadCastSdk();
    if (!ready || !window.cast?.framework || !window.chrome?.cast?.media) {
      return {
        ok: false,
        reason: "Chromecast недоступен в этом браузере.",
      };
    }

    const absolute =
      typeof window !== "undefined"
        ? new URL(opts.url, window.location.href).href
        : opts.url;

    // Chromecast fetches the URL itself — same-origin proxy helps when public.
    const ctx = window.cast.framework.CastContext.getInstance();
    let session = ctx.getCurrentSession();
    if (!session) {
      try {
        await ctx.requestSession();
      } catch {
        return { ok: false, reason: "Трансляция отменена или устройство не найдено." };
      }
      session = ctx.getCurrentSession();
    }
    if (!session) {
      return { ok: false, reason: "Нет активной сессии Chromecast." };
    }

    const mediaInfo = new window.chrome.cast.media.MediaInfo(
      absolute,
      contentTypeForUrl(absolute),
    );
    if (window.chrome.cast.media.StreamType) {
      mediaInfo.streamType = window.chrome.cast.media.StreamType.BUFFERED;
    }
    if (opts.title || opts.poster) {
      const meta = new window.chrome.cast.media.GenericMediaMetadata();
      if (opts.title) meta.title = opts.title;
      if (opts.poster) meta.images = [{ url: opts.poster }];
      mediaInfo.metadata = meta;
    }

    const request = new window.chrome.cast.media.LoadRequest(mediaInfo);
    await session.loadMedia(request);
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: "Недоступно для этого источника (CORS / тип потока).",
    };
  }
}

type AirPlayVideo = HTMLVideoElement & {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
};

export function canUseAirPlay(video?: HTMLVideoElement | null): boolean {
  if (typeof window === "undefined") return false;
  const v = (video || document.createElement("video")) as AirPlayVideo;
  return typeof v.webkitShowPlaybackTargetPicker === "function";
}

export function showAirPlayPicker(video: HTMLVideoElement | null): CastResult {
  if (!video) {
    return { ok: false, reason: "Видео ещё не готово." };
  }
  const v = video as AirPlayVideo;
  if (typeof v.webkitShowPlaybackTargetPicker !== "function") {
    return { ok: false, reason: "AirPlay недоступен в этом браузере." };
  }
  try {
    v.webkitShowPlaybackTargetPicker();
    return { ok: true };
  } catch {
    return { ok: false, reason: "Не удалось открыть AirPlay." };
  }
}

/** Subscribe to AirPlay target availability (Safari). Returns unsubscribe. */
export function subscribeAirPlayAvailability(
  video: HTMLVideoElement,
  onChange: (available: boolean) => void,
): () => void {
  const handler = (event: Event) => {
    const avail = (event as Event & { availability?: string }).availability;
    onChange(avail === "available");
  };
  video.addEventListener("webkitplaybacktargetavailabilitychanged", handler as EventListener);
  // Optimistic: if API exists, show button; event will refine.
  if (canUseAirPlay(video)) onChange(true);
  return () => {
    video.removeEventListener(
      "webkitplaybacktargetavailabilitychanged",
      handler as EventListener,
    );
  };
}
