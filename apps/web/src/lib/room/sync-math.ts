/** Pure Watch Party sync math — shared by /room and /watch (no DOM, no fetch). */

export type SyncAnchor = {
  playing: boolean;
  positionSec: number;
  rate: number;
  anchorMs: number;
};

export const DRIFT_IGNORE_SEC = 0.3;
export const DRIFT_SEEK_SEC = 3;
export const RATE_MAX_DELTA = 0.05;
export const SEEK_COOLDOWN_MS = 3000;

/** Position the host's video should be at `serverNowEstimate` (server clock, ms). */
export function expectedPosition(
  state: SyncAnchor,
  serverNowEstimate: number,
  duration?: number | null,
): number {
  let pos = state.positionSec;
  if (state.playing) {
    pos += (Math.max(0, serverNowEstimate - state.anchorMs) / 1000) * (state.rate || 1);
  }
  if (!Number.isFinite(pos) || pos < 0) pos = 0;
  if (duration && Number.isFinite(duration) && duration > 0) {
    pos = Math.min(pos, Math.max(0, duration - 0.25));
  }
  return pos;
}

export type ClockSample = { t0: number; t1: number; serverNow: number };

/**
 * Median of `serverNow − (t0 + rtt/2)` over samples (ms). Add the result to
 * `Date.now()` to estimate the server clock. Median ignores slow-RTT outliers.
 */
export function clockOffset(samples: readonly ClockSample[]): number {
  const offsets = samples
    .filter((s) => Number.isFinite(s.serverNow) && s.t1 >= s.t0)
    .map((s) => s.serverNow - (s.t0 + (s.t1 - s.t0) / 2))
    .sort((a, b) => a - b);
  if (!offsets.length) return 0;
  const mid = offsets.length >> 1;
  return offsets.length % 2 ? offsets[mid]! : (offsets[mid - 1]! + offsets[mid]!) / 2;
}

export type DriftDecision =
  | { kind: "none" }
  | { kind: "rate"; rate: number }
  | { kind: "seek"; to?: undefined };

/**
 * `drift` = local − expected (seconds; positive = we are ahead).
 * <0.3 s ignore · 0.3–3 s nudge playbackRate ±5 % proportionally · >3 s seek
 * (callers then wait SEEK_COOLDOWN_MS before another seek). While buffering
 * we never touch the rate.
 */
export function driftDecision(
  drift: number,
  opts: { buffering?: boolean; baseRate?: number } = {},
): DriftDecision {
  const base = opts.baseRate || 1;
  const abs = Math.abs(drift);
  if (opts.buffering || !Number.isFinite(drift) || abs < DRIFT_IGNORE_SEC) {
    return { kind: "none" };
  }
  if (abs > DRIFT_SEEK_SEC) return { kind: "seek" };
  const span = DRIFT_SEEK_SEC - DRIFT_IGNORE_SEC;
  const strength = Math.min(1, (abs - DRIFT_IGNORE_SEC) / span);
  const delta = RATE_MAX_DELTA * (0.4 + 0.6 * strength);
  return { kind: "rate", rate: base * (drift > 0 ? 1 - delta : 1 + delta) };
}

/**
 * Ignore a snapshot older than a revision we already applied, and the echo of
 * our own PATCH (host): `lastConfirmedOwnRev` is the revision our last write
 * produced — snapshots at or below it are our own state, not remote news.
 */
export function acceptSnapshot(
  rev: number,
  lastAppliedRev: number,
  lastConfirmedOwnRev = -1,
): boolean {
  if (!Number.isFinite(rev)) return false;
  if (rev <= lastAppliedRev) return false;
  if (rev <= lastConfirmedOwnRev) return false;
  return true;
}
