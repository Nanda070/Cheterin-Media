/**
 * Site → desktop shell Discord Rich Presence bridge.
 * No-ops in ordinary browsers. Shell maps payload → SET_ACTIVITY / CLEAR (no party fields).
 */

import {
  getDesktopBridge,
  isDesktopShellRuntime,
} from "@/lib/desktop/detect";

export const DESKTOP_PRESENCE_SOURCE = "chetmedia-desktop";

export type DesktopPresencePayload = {
  title: string;
  episode?: string | number;
  slug: string;
  watchUrl: string;
  /** Unix ms */
  startedAt?: number;
  /** Unix ms */
  endsAt?: number;
  /** HTTPS poster preferred; shell falls back to asset key `chetmedia`. */
  imageUrl?: string;
  state?: "watching" | "browsing" | "idle" | string;
};

export function buildWatchPresenceUrl(slug: string, episode: number): string {
  const s = String(slug || "").replace(/^\/+|\/+$/g, "");
  const ep = Number.isFinite(episode) && episode > 0 ? Math.floor(episode) : 1;
  return `https://chetmedia.com/watch/${encodeURIComponent(s)}/${ep}`;
}

/** Timestamps for Discord progress bar from player position (seconds). */
export function presenceTimestampsFromPlayback(
  currentSec: number,
  durationSec: number,
  nowMs: number = Date.now(),
): { startedAt: number; endsAt?: number } {
  const cur = Number.isFinite(currentSec) && currentSec > 0 ? currentSec : 0;
  const startedAt = Math.floor(nowMs - cur * 1000);
  if (Number.isFinite(durationSec) && durationSec > 1) {
    return {
      startedAt,
      endsAt: Math.floor(startedAt + durationSec * 1000),
    };
  }
  return { startedAt };
}

export function postDesktopPresence(payload: DesktopPresencePayload): void {
  if (typeof window === "undefined") return;
  if (!isDesktopShellRuntime()) return;
  if (!payload?.title?.trim() || !payload?.watchUrl?.trim()) return;

  const bridge = getDesktopBridge();
  if (bridge?.postPresence) {
    try {
      void bridge.postPresence(payload);
    } catch {
      /* soft degrade */
    }
    return;
  }

  try {
    window.postMessage(
      { source: DESKTOP_PRESENCE_SOURCE, type: "presence", payload },
      "*",
    );
  } catch {
    /* ignore */
  }
}

export function clearDesktopPresence(): void {
  if (typeof window === "undefined") return;
  if (!isDesktopShellRuntime()) return;

  const bridge = getDesktopBridge();
  if (bridge?.clearPresence) {
    try {
      void bridge.clearPresence();
    } catch {
      /* soft degrade */
    }
    return;
  }

  try {
    window.postMessage(
      { source: DESKTOP_PRESENCE_SOURCE, type: "presence_clear" },
      "*",
    );
  } catch {
    /* ignore */
  }
}
