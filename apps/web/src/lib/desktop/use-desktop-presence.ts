"use client";

import { useEffect, useRef } from "react";
import { isDesktopShellRuntime } from "@/lib/desktop/detect";
import {
  buildWatchPresenceUrl,
  clearDesktopPresence,
  postDesktopPresence,
  presenceTimestampsFromPlayback,
} from "@/lib/desktop/presence";

type Opts = {
  title: string;
  slug: string;
  episode: number;
  poster?: string | null;
  /** True while media is actively playing (not user-paused). */
  playing: boolean;
  currentSec: number;
  durationSec: number;
  /** Bump on seek / episode change to refresh timestamps. */
  refreshToken?: number | string;
};

/**
 * Emit Discord Rich Presence via desktop shell while watching; clear on pause / leave.
 * No-op outside ChetMediaDesktop UA / bridge / ?desktop=1.
 */
export function useDesktopDiscordPresence({
  title,
  slug,
  episode,
  poster,
  playing,
  currentSec,
  durationSec,
  refreshToken = 0,
}: Opts): void {
  const posRef = useRef({ currentSec, durationSec });
  posRef.current = { currentSec, durationSec };

  useEffect(() => {
    if (!isDesktopShellRuntime()) return;

    if (!playing || !title?.trim() || !slug?.trim()) {
      clearDesktopPresence();
      return;
    }

    const { currentSec: cur, durationSec: dur } = posRef.current;
    const { startedAt, endsAt } = presenceTimestampsFromPlayback(cur, dur);
    const imageUrl =
      typeof poster === "string" && poster.trim().startsWith("https://")
        ? poster.trim()
        : undefined;

    postDesktopPresence({
      title: title.trim(),
      episode,
      slug,
      watchUrl: buildWatchPresenceUrl(slug, episode),
      startedAt,
      endsAt,
      imageUrl,
    });

    return () => {
      clearDesktopPresence();
    };
  }, [title, slug, episode, poster, playing, refreshToken]);
}
