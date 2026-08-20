import Hls, { type ErrorData, type HlsConfig } from "hls.js";

/** Shared VOD defaults for watch + room players. Prefer a quick first frame, then climb. */
export const HLS_FAST: Partial<HlsConfig> = {
  enableWorker: true,
  lowLatencyMode: false,
  backBufferLength: 30,
  /** Short start buffer → earlier first frame; raised after first frag in watch-player. */
  maxBufferLength: 8,
  maxMaxBufferLength: 36,
  maxBufferSize: 36 * 1000 * 1000,
  maxBufferHole: 0.5,
  startFragPrefetch: true,
  testBandwidth: true,
  progressive: true,
  fragLoadingTimeOut: 8000,
  manifestLoadingTimeOut: 8000,
  levelLoadingTimeOut: 8000,
  fragLoadingMaxRetry: 5,
  manifestLoadingMaxRetry: 3,
  levelLoadingMaxRetry: 3,
  /** ~mid bitrate estimate so ABR doesn't start at the bottom rung. */
  abrEwmaDefaultEstimate: 2_500_000,
  abrEwmaFastVoD: 3,
  abrEwmaSlowVoD: 9,
  abrBandWidthFactor: 0.9,
  abrBandWidthUpFactor: 0.7,
  maxStarvationDelay: 2,
};

export type HlsRecoveryHandlers = {
  onRecovering?: () => void;
  /** Local recoveries failed — re-resolve stream URL or surface an error. */
  onExhausted?: (data: ErrorData) => void;
};

export type HlsRecovery = {
  dispose: () => void;
  nudge: () => void;
};

/**
 * Fatal-error ladder: startLoad → recoverMediaError →
 * swapAudioCodec+recover → onExhausted.
 * Non-fatal buffer stalls nudge startLoad.
 */
export function bindHlsRecovery(
  hls: Hls,
  handlers: HlsRecoveryHandlers = {},
): HlsRecovery {
  let networkAttempts = 0;
  let mediaAttempts = 0;
  let disposed = false;

  const resetCounters = () => {
    networkAttempts = 0;
    mediaAttempts = 0;
  };

  const onError = (_evt: string, data: ErrorData) => {
    if (disposed) return;

    if (!data.fatal) {
      if (
        data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR ||
        data.details === Hls.ErrorDetails.BUFFER_SEEK_OVER_HOLE
      ) {
        try {
          hls.startLoad();
        } catch {
          /* ignore */
        }
      }
      return;
    }

    handlers.onRecovering?.();

    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
      networkAttempts += 1;
      if (networkAttempts <= 3) {
        try {
          hls.startLoad();
        } catch {
          handlers.onExhausted?.(data);
        }
        return;
      }
      handlers.onExhausted?.(data);
      return;
    }

    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
      mediaAttempts += 1;
      if (mediaAttempts === 1) {
        try {
          hls.recoverMediaError();
        } catch {
          handlers.onExhausted?.(data);
        }
        return;
      }
      if (mediaAttempts === 2) {
        try {
          hls.swapAudioCodec();
          hls.recoverMediaError();
        } catch {
          handlers.onExhausted?.(data);
        }
        return;
      }
      handlers.onExhausted?.(data);
      return;
    }

    handlers.onExhausted?.(data);
  };

  hls.on(Hls.Events.ERROR, onError);
  hls.on(Hls.Events.MANIFEST_PARSED, resetCounters);
  hls.on(Hls.Events.FRAG_LOADED, resetCounters);

  return {
    dispose: () => {
      disposed = true;
      hls.off(Hls.Events.ERROR, onError);
    },
    nudge: () => {
      if (disposed) return;
      try {
        hls.startLoad();
      } catch {
        /* ignore */
      }
    },
  };
}

export function destroyHls(hls: Hls | null | undefined) {
  if (!hls) return;
  try {
    hls.stopLoad();
    hls.detachMedia();
    hls.destroy();
  } catch {
    /* ignore */
  }
}

/** Bust proxy/CDN caches when reloading an expired playlist URL. */
export function withCacheBust(url: string): string {
  if (!url) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_cb=${Date.now()}`;
}
