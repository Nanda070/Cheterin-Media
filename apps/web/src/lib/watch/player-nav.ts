/**
 * Cross-navigation signals for in-player episode changes (next / auto-next).
 * Soft-nav keeps the player shell (and fullscreen) alive; hard-nav uses
 * sessionStorage so a remounted player can re-request fullscreen.
 */

const SKIP_RESUME_KEY = "chetmedia.player.skipResume";
const RESTORE_FS_KEY = "chetmedia.player.restoreFullscreen";

function canUseSession() {
  return typeof window !== "undefined" && typeof sessionStorage !== "undefined";
}

/** True when the document (or webkit) is currently fullscreen. */
export function isPlayerFullscreenActive(): boolean {
  if (typeof document === "undefined") return false;
  const webkit = Boolean(
    (document as Document & { webkitFullscreenElement?: Element | null })
      .webkitFullscreenElement,
  );
  const v = document.querySelector("video") as
    | (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean })
    | null;
  return Boolean(
    document.fullscreenElement || webkit || v?.webkitDisplayingFullscreen,
  );
}

/**
 * Call immediately before navigating to the next episode from the player
 * (control bar, ended card, auto-next, auto-skip ED, next keybind).
 */
export function markInPlayerNextEpisodeNav() {
  if (!canUseSession()) return;
  try {
    sessionStorage.setItem(SKIP_RESUME_KEY, "1");
    if (isPlayerFullscreenActive()) {
      sessionStorage.setItem(RESTORE_FS_KEY, "1");
    } else {
      sessionStorage.removeItem(RESTORE_FS_KEY);
    }
  } catch {
    /* ignore */
  }
}

/** Consume once: skip continue-watching / resume dialog on the new episode. */
export function takeSkipResumeNav(): boolean {
  if (!canUseSession()) return false;
  try {
    const v = sessionStorage.getItem(SKIP_RESUME_KEY);
    if (v) sessionStorage.removeItem(SKIP_RESUME_KEY);
    return v === "1";
  } catch {
    return false;
  }
}

/** Peek without consuming (Strict Mode remounts must not lose the intent). */
export function peekRestoreFullscreenNav(): boolean {
  if (!canUseSession()) return false;
  try {
    return sessionStorage.getItem(RESTORE_FS_KEY) === "1";
  } catch {
    return false;
  }
}

/** Clear after fullscreen was restored (or abandoned). */
export function clearRestoreFullscreenNav() {
  if (!canUseSession()) return;
  try {
    sessionStorage.removeItem(RESTORE_FS_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Consume once: re-request fullscreen after the new player mounts.
 * Prefer peek + clearRestoreFullscreenNav after a successful enter.
 */
export function takeRestoreFullscreenNav(): boolean {
  if (!peekRestoreFullscreenNav()) return false;
  clearRestoreFullscreenNav();
  return true;
}
