/**
 * Cross-navigation signals for in-player episode changes (next / auto-next).
 * Full document navigation remounts the player — flags survive via sessionStorage.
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
  return Boolean(document.fullscreenElement || webkit);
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

/** Consume once: re-request fullscreen after the new player mounts. */
export function takeRestoreFullscreenNav(): boolean {
  if (!canUseSession()) return false;
  try {
    const v = sessionStorage.getItem(RESTORE_FS_KEY);
    if (v) sessionStorage.removeItem(RESTORE_FS_KEY);
    return v === "1";
  } catch {
    return false;
  }
}
