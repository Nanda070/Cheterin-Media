"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  acceptSnapshot,
  clockOffset,
  driftDecision,
  expectedPosition,
  SEEK_COOLDOWN_MS,
  type ClockSample,
} from "@/lib/room/sync-math";
import { readRoomMemberToken } from "@/lib/room/member-client";

/** Server state as sent by GET /api/rooms and the SSE stream (`state`). */
export type RoomSyncSnapshot = {
  slug: string;
  episode: number;
  provider: string | null;
  voice: string | null;
  playing: boolean;
  positionSec: number;
  rate: number;
  anchorMs: number;
  syncRevision: number;
  chatRevision: number;
  serverNow: number;
  hostOnline: boolean;
};

/** Whatever else the payload carries (room, messages, queue…) goes to `onPayload`. */
export type RoomSyncPayload = {
  state?: RoomSyncSnapshot;
  isHost?: boolean;
  [key: string]: unknown;
};

export type RoomConnection = "connecting" | "live" | "poll" | "offline";

export type RoomReport = {
  playing?: boolean;
  currentTime?: number;
  rate?: number;
  episode?: number;
  provider?: string;
  voice?: string;
  heartbeat?: boolean;
};

type Options = {
  code: string;
  /** Host (or cohost) drives the room; everyone else follows. */
  isHost: boolean;
  getVideo: () => HTMLVideoElement | null;
  /** Changes whenever the media source is swapped (A2: re-apply after load). */
  mediaKey: string | null;
  onPayload?: (data: RoomSyncPayload) => void;
  /** Called for every accepted remote state (episode / source changes etc.). */
  onRemoteState?: (state: RoomSyncSnapshot) => void;
  /** Skip all video control (e.g. iframe-only source) but keep the connection. */
  controlVideo?: boolean;
  /** false → no connection at all (hook is mounted unconditionally). */
  enabled?: boolean;
};

const HEARTBEAT_MS = 5000;
const DRIFT_TICK_MS = 1000;
const CLOCK_REFRESH_MS = 30_000;
const POLL_MS = 2000;
const BACKOFF_MAX_MS = 15_000;
const SUPPRESS_MS = 700;

export function useRoomSync(opts: Options) {
  const { code } = opts;
  const [connection, setConnection] = useState<RoomConnection>("connecting");
  const [state, setState] = useState<RoomSyncSnapshot | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [driftSec, setDriftSec] = useState(0);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [localPaused, setLocalPaused] = useState(false);

  const optsRef = useRef(opts);
  const stateRef = useRef<RoomSyncSnapshot | null>(null);
  const offsetRef = useRef(0);
  const samplesRef = useRef<ClockSample[]>([]);
  const lastAppliedRev = useRef(-1);
  const lastOwnRev = useRef(-1);
  const pendingApply = useRef(false);
  const firstHostApplied = useRef(false);
  const suppressUntil = useRef(0);
  const lastSeekAt = useRef(0);
  const nudging = useRef(false);
  const bufferingRef = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    optsRef.current = opts;
  });

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const suppress = useCallback((ms = SUPPRESS_MS) => {
    suppressUntil.current = Date.now() + ms;
  }, []);

  /** Apply the room state to <video>. `hard` = explicit change, not a drift tick. */
  const applyState = useCallback(
    (st: RoomSyncSnapshot, hard: boolean) => {
      const o = optsRef.current;
      if (o.controlVideo === false) return;
      const v = o.getVideo();
      if (!v) return;
      if (v.readyState < 1) {
        // A1/A2: metadata not there yet — apply from loadedmetadata/canplay.
        pendingApply.current = true;
        return;
      }
      pendingApply.current = false;
      const dur = Number.isFinite(v.duration) ? v.duration : undefined;
      const target = expectedPosition(st, serverNow(), dur);
      const drift = (v.currentTime || 0) - target;
      suppress();
      const seekThreshold = st.playing ? 0.5 : 0.25;
      if (hard && Math.abs(drift) > seekThreshold) {
        v.currentTime = target;
        lastSeekAt.current = Date.now();
      }
      if (!nudging.current && v.playbackRate !== st.rate) v.playbackRate = st.rate;
      if (st.playing) {
        if (v.paused) {
          void v.play().then(
            () => setNeedsGesture(false),
            () => setNeedsGesture(true), // A14: autoplay blocked → overlay
          );
        }
      } else if (!v.paused) {
        v.pause();
      }
      setLocalPaused(false);
    },
    [serverNow, suppress],
  );

  const handleState = useCallback(
    (st: RoomSyncSnapshot) => {
      stateRef.current = st;
      setState(st);
      const o = optsRef.current;
      if (o.isHost) {
        // A4: the host never follows its own echo — only the very first load.
        if (!firstHostApplied.current) {
          firstHostApplied.current = true;
          lastAppliedRev.current = st.syncRevision;
          applyState(st, true);
        }
        return;
      }
      if (acceptSnapshot(st.syncRevision, lastAppliedRev.current, lastOwnRev.current)) {
        lastAppliedRev.current = st.syncRevision;
        applyState(st, true);
        o.onRemoteState?.(st);
      } else if (lastAppliedRev.current < 0) {
        lastAppliedRev.current = st.syncRevision;
        applyState(st, true);
        o.onRemoteState?.(st);
      }
    },
    [applyState],
  );

  const handlePayload = useCallback(
    (data: RoomSyncPayload) => {
      optsRef.current.onPayload?.(data);
      if (data.state) handleState(data.state);
    },
    [handleState],
  );

  /** GET /api/rooms — fallback poll, visibility check and a clock sample. */
  const refresh = useCallback(async () => {
    const t0 = Date.now();
    try {
      const res = await fetch(`/api/rooms?code=${encodeURIComponent(code)}`, {
        cache: "no-store",
      });
      const t1 = Date.now();
      if (!res.ok) return;
      const data = (await res.json()) as RoomSyncPayload;
      if (data.state && Number.isFinite(data.state.serverNow)) {
        samplesRef.current = [
          ...samplesRef.current.slice(-6),
          { t0, t1, serverNow: data.state.serverNow },
        ];
        offsetRef.current = clockOffset(samplesRef.current);
        setLatencyMs(Math.round((t1 - t0) / 2));
      }
      handlePayload(data);
    } catch {
      /* network blip — SSE/poll will retry */
    }
  }, [code, handlePayload]);

  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  // --- Subscription: SSE + backoff, temporary poll, visibility re-check (A15) ---
  const enabled = opts.enabled !== false;
  useEffect(() => {
    if (!enabled) return;
    let es: EventSource | null = null;
    let pollId: number | null = null;
    let retryId: number | null = null;
    let backoff = 1000;
    let dead = false;

    const stopPoll = () => {
      if (pollId != null) window.clearInterval(pollId);
      pollId = null;
    };
    const connect = () => {
      if (dead) return;
      try {
        es = new EventSource(`/api/rooms/stream?code=${encodeURIComponent(code)}`);
      } catch {
        startPoll();
        return;
      }
      es.onopen = () => {
        backoff = 1000;
        stopPoll();
        setConnection("live");
      };
      es.onmessage = (ev) => {
        backoff = 1000;
        stopPoll();
        setConnection("live");
        try {
          const data = JSON.parse(ev.data) as RoomSyncPayload & { error?: string };
          if (data.error) return;
          handlePayload(data);
        } catch {
          /* ignore malformed frame */
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        startPoll();
        if (!dead && retryId == null) {
          retryId = window.setTimeout(() => {
            retryId = null;
            connect();
          }, backoff);
          backoff = Math.min(BACKOFF_MAX_MS, backoff * 2);
        }
      };
    };
    const startPoll = () => {
      setConnection(navigator.onLine === false ? "offline" : "poll");
      if (pollId == null) {
        pollId = window.setInterval(() => void refreshRef.current(), POLL_MS);
        void refreshRef.current();
      }
    };

    void refreshRef.current();
    connect();
    const clockId = window.setInterval(() => void refreshRef.current(), CLOCK_REFRESH_MS);

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void refreshRef.current().then(() => {
        const st = stateRef.current;
        if (st && !optsRef.current.isHost) applyState(st, true);
      });
      if (!es && retryId == null) connect();
    };
    const onOnline = () => {
      void refreshRef.current();
      if (!es && retryId == null) connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onVisible);

    return () => {
      dead = true;
      es?.close();
      stopPoll();
      if (retryId != null) window.clearTimeout(retryId);
      window.clearInterval(clockId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onVisible);
    };
  }, [code, enabled, handlePayload, applyState]);

  // --- Write path (host) ---
  const report = useCallback(
    async (extra: RoomReport = {}) => {
      const o = optsRef.current;
      if (!o.isHost) return null;
      const v = o.getVideo();
      const ready = v && v.readyState >= 1;
      const memberToken = readRoomMemberToken(code);
      const body: Record<string, unknown> = {
        code,
        baseRevision: Math.max(lastAppliedRev.current, lastOwnRev.current, 0),
        ...(memberToken ? { memberToken } : {}),
        ...extra,
      };
      if (ready && o.controlVideo !== false) {
        if (body.playing === undefined) body.playing = !v.paused && !v.ended;
        if (body.currentTime === undefined) body.currentTime = v.currentTime || 0;
        if (body.rate === undefined) body.rate = v.playbackRate || 1;
        if (Number.isFinite(v.duration) && v.duration > 0) body.duration = v.duration;
      }
      // Server bounds: currentTime ≥ 0, ≤ 6 h.
      if (typeof body.currentTime === "number") {
        body.currentTime = Math.max(0, Math.min(6 * 3600, body.currentTime as number));
      }
      try {
        const t0 = Date.now();
        const res = await fetch("/api/rooms", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const t1 = Date.now();
        if (!res.ok) return null;
        const data = (await res.json()) as {
          syncRevision?: number;
          serverNow?: number;
          corrected?: boolean;
          state?: RoomSyncSnapshot | null;
        };
        if (typeof data.serverNow === "number") {
          samplesRef.current = [
            ...samplesRef.current.slice(-6),
            { t0, t1, serverNow: data.serverNow },
          ];
          offsetRef.current = clockOffset(samplesRef.current);
          setLatencyMs(Math.round((t1 - t0) / 2));
        }
        if (typeof data.syncRevision === "number") {
          lastOwnRev.current = Math.max(lastOwnRev.current, data.syncRevision);
          lastAppliedRev.current = Math.max(lastAppliedRev.current, data.syncRevision);
        }
        if (data.state) {
          stateRef.current = data.state;
          setState(data.state);
        }
        return data;
      } catch {
        return null;
      }
    },
    [code],
  );

  // --- <video> bindings: host reports events, guests wait for metadata ---
  useEffect(() => {
    const video = opts.getVideo();
    if (!enabled || !video || opts.controlVideo === false) return;
    let debounce: number | null = null;
    const schedule = () => {
      if (Date.now() < suppressUntil.current) return;
      if (video.readyState < 1) return; // source being torn down
      if (debounce != null) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        debounce = null;
        void report();
      }, 120);
    };
    const onEnded = () => {
      if (!optsRef.current.isHost) return;
      // A13: stop the room clock at the end instead of extrapolating forever.
      void report({ playing: false, currentTime: video.duration || video.currentTime });
    };
    let mediaFresh = true;
    const onReady = () => {
      const st = stateRef.current;
      if (!st) return;
      if (optsRef.current.isHost) {
        if (!firstHostApplied.current) {
          firstHostApplied.current = true;
          applyState(st, true);
        }
        return;
      }
      // A1/A2: first ready event after (re)loading a source -> jump to the host.
      if (pendingApply.current || mediaFresh) {
        mediaFresh = false;
        applyState(st, true);
      }
    };
    const onWaiting = () => {
      bufferingRef.current = true;
    };
    const onPlaying = () => {
      bufferingRef.current = false;
    };
    const onLocalPause = () => {
      if (optsRef.current.isHost || Date.now() < suppressUntil.current) return;
      const st = stateRef.current;
      if (st?.playing) setLocalPaused(true);
    };
    const onLocalPlay = () => setLocalPaused(false);

    if (optsRef.current.isHost) {
      video.addEventListener("play", schedule);
      video.addEventListener("pause", schedule);
      video.addEventListener("seeked", schedule);
      video.addEventListener("ratechange", schedule);
      video.addEventListener("ended", onEnded);
    } else {
      video.addEventListener("pause", onLocalPause);
      video.addEventListener("play", onLocalPlay);
    }
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    // Source may already be ready (hook mounted late).
    if (video.readyState >= 1) onReady();

    return () => {
      if (debounce != null) window.clearTimeout(debounce);
      video.removeEventListener("play", schedule);
      video.removeEventListener("pause", schedule);
      video.removeEventListener("seeked", schedule);
      video.removeEventListener("ratechange", schedule);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("pause", onLocalPause);
      video.removeEventListener("play", onLocalPlay);
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, opts.mediaKey, opts.isHost, opts.controlVideo, applyState, report]);

  // --- Host heartbeat (A5) + guest drift loop (A6) ---
  useEffect(() => {
    if (!enabled) return;
    if (opts.isHost) {
      const id = window.setInterval(() => {
        if (document.visibilityState === "hidden" && !optsRef.current.getVideo()) return;
        void report({ heartbeat: true });
      }, HEARTBEAT_MS);
      queueMicrotask(() => void report({ heartbeat: true }));
      return () => window.clearInterval(id);
    }
    const id = window.setInterval(() => {
      const st = stateRef.current;
      const o = optsRef.current;
      const v = o.getVideo();
      if (!st || !v || o.controlVideo === false || v.readyState < 1) return;
      const target = expectedPosition(
        st,
        serverNow(),
        Number.isFinite(v.duration) ? v.duration : undefined,
      );
      const drift = (v.currentTime || 0) - target;
      setDriftSec((prev) => (Math.abs(prev - drift) > 0.15 ? drift : prev));
      if (!st.playing || v.paused || v.seeking) return;
      const decision = driftDecision(drift, {
        buffering: bufferingRef.current,
        baseRate: st.rate,
      });
      if (decision.kind === "rate") {
        nudging.current = true;
        suppress();
        if (Math.abs(v.playbackRate - decision.rate) > 0.004) v.playbackRate = decision.rate;
      } else {
        if (nudging.current) {
          nudging.current = false;
          suppress();
          v.playbackRate = st.rate;
        }
        if (decision.kind === "seek" && Date.now() - lastSeekAt.current > SEEK_COOLDOWN_MS) {
          lastSeekAt.current = Date.now();
          suppress();
          v.currentTime = target;
        }
      }
    }, DRIFT_TICK_MS);
    return () => window.clearInterval(id);
  }, [enabled, opts.isHost, report, serverNow, suppress]);

  /** A14: user gesture — start playback and re-sync in one go. */
  const joinNow = useCallback(() => {
    const st = stateRef.current;
    const v = optsRef.current.getVideo();
    if (!st || !v) return;
    setNeedsGesture(false);
    applyState(st, true);
    if (st.playing && v.paused) {
      void v.play().catch(() => setNeedsGesture(true));
    }
  }, [applyState]);

  /** D2: guest «вернуться к хосту». */
  const syncToHost = useCallback(() => {
    const st = stateRef.current;
    if (!st) return;
    applyState(st, true);
    const v = optsRef.current.getVideo();
    if (st.playing && v?.paused) void v.play().catch(() => setNeedsGesture(true));
  }, [applyState]);

  return {
    connection,
    state,
    latencyMs,
    driftSec,
    needsGesture,
    localPaused,
    hostOnline: state?.hostOnline ?? true,
    inSync: Math.abs(driftSec) < 1,
    report,
    refresh,
    joinNow,
    syncToHost,
    suppress,
  };
}
