/**
 * Watch Party sync math invariants. Usage: npx tsx scripts/check-room-sync-math.ts
 */
import {
  acceptSnapshot,
  clockOffset,
  driftDecision,
  expectedPosition,
} from "../src/lib/room/sync-math";

let failed = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else console.log(`ok: ${msg}`);
}

const s = { playing: true, positionSec: 100, rate: 1, anchorMs: 1_000_000 };
check(expectedPosition(s, 1_010_000) === 110, "playing advances by elapsed");
check(expectedPosition({ ...s, playing: false }, 1_010_000) === 100, "paused holds position");
check(expectedPosition({ ...s, rate: 1.5 }, 1_010_000) === 115, "rate scales elapsed");
check(expectedPosition(s, 999_000) === 100, "now before anchor never goes backwards");
check(expectedPosition(s, 1_900_000, 200) < 200, "clamped below duration");
check(expectedPosition({ ...s, positionSec: -5, playing: false }, 0) === 0, "negative → 0");

const samples = [
  { t0: 1000, t1: 1100, serverNow: 5050 }, // offset 4000
  { t0: 2000, t1: 2060, serverNow: 6030 }, // offset 4000
  { t0: 3000, t1: 4000, serverNow: 8000 }, // slow outlier: offset 4500
];
check(clockOffset(samples) === 4000, "median ignores slow-RTT outlier");
check(clockOffset([]) === 0, "no samples → 0");

check(driftDecision(0.1).kind === "none", "<0.3 s ignored");
check(driftDecision(-0.29).kind === "none", "negative <0.3 s ignored");
const behind = driftDecision(-1.5);
check(behind.kind === "rate" && behind.rate > 1 && behind.rate <= 1.05, "behind → speed up ≤5 %");
const ahead = driftDecision(2.5);
check(ahead.kind === "rate" && ahead.rate < 1 && ahead.rate >= 0.95, "ahead → slow down ≤5 %");
const small = driftDecision(-0.5);
const big = driftDecision(-2.9);
check(
  small.kind === "rate" && big.kind === "rate" && big.rate > small.rate,
  "rate nudge grows with drift",
);
check(driftDecision(3.5).kind === "seek", ">3 s seeks");
check(driftDecision(-9).kind === "seek", "far behind seeks");
check(driftDecision(5, { buffering: true }).kind === "none", "buffering never corrects");

check(acceptSnapshot(5, 4) === true, "newer revision accepted");
check(acceptSnapshot(4, 4) === false, "same revision ignored");
check(acceptSnapshot(3, 4) === false, "older revision ignored");
check(acceptSnapshot(7, 4, 7) === false, "own echo ignored");
check(acceptSnapshot(8, 4, 7) === true, "newer than own echo accepted");

if (failed) {
  console.error(`\n${failed} failure(s)`);
  process.exit(1);
}
console.log("\ncheck-room-sync-math: all ok");
