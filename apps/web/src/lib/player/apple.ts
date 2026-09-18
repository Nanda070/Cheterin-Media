/**
 * Safari / iOS media helpers — native HLS, fullscreen, gesture unlock.
 */

/** True when the element can use Apple's native HLS demuxer. */
export function canUseNativeHls(video: HTMLMediaElement): boolean {
  return Boolean(video.canPlayType("application/vnd.apple.mpegurl"));
}

/**
 * Prefer native HLS on Apple (AirPlay, battery, textTracks) even when MSE/hls.js
 * also claims support (desktop Safari).
 */
export function shouldPreferNativeHls(video: HTMLMediaElement): boolean {
  return canUseNativeHls(video);
}

type WebkitVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

/** Enter fullscreen with iOS webkitEnterFullscreen fallback (video only). */
export async function enterMediaFullscreen(opts: {
  shell: HTMLElement | null;
  video: HTMLVideoElement | null;
}): Promise<"entered" | "noop"> {
  const { shell, video } = opts;
  const v = video as WebkitVideo | null;

  if (document.fullscreenElement || v?.webkitDisplayingFullscreen) {
    return "entered";
  }

  if (shell && typeof shell.requestFullscreen === "function") {
    try {
      await shell.requestFullscreen();
      return "entered";
    } catch {
      /* iOS often rejects element fullscreen — fall through to video */
    }
  }

  if (typeof v?.webkitEnterFullscreen === "function") {
    try {
      v.webkitEnterFullscreen();
      return "entered";
    } catch {
      return "noop";
    }
  }

  return "noop";
}

/** Enter/exit fullscreen with iOS webkitEnterFullscreen fallback (video only). */
export async function toggleMediaFullscreen(opts: {
  shell: HTMLElement | null;
  video: HTMLVideoElement | null;
}): Promise<"entered" | "exited" | "noop"> {
  const { shell, video } = opts;
  const v = video as WebkitVideo | null;

  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return "exited";
  }
  if (v?.webkitDisplayingFullscreen) {
    v.webkitExitFullscreen?.();
    return "exited";
  }

  return enterMediaFullscreen({ shell, video });
}

/** Track standard + webkit fullscreen for UI chrome. */
export function subscribeFullscreenChange(onChange: (active: boolean) => void): () => void {
  const sync = () => {
    const webkit =
      typeof document !== "undefined" &&
      Boolean(
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement,
      );
    onChange(Boolean(document.fullscreenElement || webkit));
  };
  document.addEventListener("fullscreenchange", sync);
  document.addEventListener("webkitfullscreenchange", sync as EventListener);
  // iOS video-native fullscreen (does not fire document fullscreenchange)
  const onBegin = () => onChange(true);
  const onEnd = () => onChange(false);
  document.addEventListener("webkitbeginfullscreen", onBegin as EventListener, true);
  document.addEventListener("webkitendfullscreen", onEnd as EventListener, true);
  sync();
  return () => {
    document.removeEventListener("fullscreenchange", sync);
    document.removeEventListener("webkitfullscreenchange", sync as EventListener);
    document.removeEventListener("webkitbeginfullscreen", onBegin as EventListener, true);
    document.removeEventListener("webkitendfullscreen", onEnd as EventListener, true);
  };
}

/**
 * iOS / Safari often block programmatic play() until a user gesture.
 * Arm once; first touch/click attempts play (then pause if still intentionally paused).
 */
export function armMediaGestureUnlock(
  getVideo: () => HTMLMediaElement | null,
  opts?: { shouldStayPaused?: () => boolean },
): () => void {
  let done = false;
  const unlock = () => {
    if (done) return;
    const video = getVideo();
    if (!video) return;
    done = true;
    const stayPaused = opts?.shouldStayPaused?.() ?? video.paused;
    const p = video.play();
    if (p && typeof p.then === "function") {
      void p
        .then(() => {
          if (stayPaused) video.pause();
        })
        .catch(() => undefined);
    }
    teardown();
  };
  const teardown = () => {
    window.removeEventListener("touchend", unlock);
    window.removeEventListener("pointerup", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("touchend", unlock, { once: true, passive: true });
  window.addEventListener("pointerup", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
  return teardown;
}

/** Collect subtitle/caption textTracks (Safari native HLS). */
export function listNativeSubtitleTracks(
  video: HTMLMediaElement,
  labelFor: (index: number) => string,
): { id: number; label: string }[] {
  const tracks: { id: number; label: string }[] = [];
  if (!video.textTracks) return tracks;
  for (let i = 0; i < video.textTracks.length; i++) {
    const track = video.textTracks[i];
    if (!track) continue;
    if (track.kind !== "subtitles" && track.kind !== "captions") continue;
    tracks.push({
      id: i,
      label: track.label || track.language || labelFor(tracks.length + 1),
    });
  }
  return tracks;
}

/** Show one native textTrack by index; hide others. id < 0 disables all. */
export function applyNativeSubtitleTrack(video: HTMLMediaElement, id: number) {
  if (!video.textTracks) return;
  for (let i = 0; i < video.textTracks.length; i++) {
    const track = video.textTracks[i];
    if (!track) continue;
    if (track.kind !== "subtitles" && track.kind !== "captions") continue;
    track.mode = i === id ? "showing" : "hidden";
  }
}
