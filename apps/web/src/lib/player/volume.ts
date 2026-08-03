const VOLUME_KEY = "chetmedia.player.volume";
const MUTED_KEY = "chetmedia.player.muted";

function canUseStorage() {
  return typeof window !== "undefined";
}

/** 0–1; default 1 when unset / invalid. */
export function getPlayerVolume(): number {
  if (!canUseStorage()) return 1;
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw == null) return 1;
    const n = Number(raw);
    if (!Number.isFinite(n)) return 1;
    return Math.min(1, Math.max(0, n));
  } catch {
    return 1;
  }
}

/** Default false — never force mute when unset. */
export function getPlayerMuted(): boolean {
  if (!canUseStorage()) return false;
  try {
    return localStorage.getItem(MUTED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setPlayerVolumePrefs(volume: number, muted: boolean) {
  if (!canUseStorage()) return;
  try {
    const v = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
    localStorage.setItem(VOLUME_KEY, String(v));
    localStorage.setItem(MUTED_KEY, muted ? "true" : "false");
  } catch {
    /* ignore quota / private mode */
  }
}

/** Apply saved prefs to a media element before playback. */
export function applyPlayerVolume(video: HTMLMediaElement) {
  const volume = getPlayerVolume();
  video.volume = volume;
  // Restore mute only when the user had muted; otherwise leave unmuted.
  video.muted = getPlayerMuted();
}
