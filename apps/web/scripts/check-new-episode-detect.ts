/**
 * Invariants for new-episode detection (cursor must track listed eps, not season plan).
 * Usage (from apps/web): npx tsx scripts/check-new-episode-detect.ts
 */
import {
  availableFromResolve,
  listedEpisodesAvailable,
} from "../src/lib/notifications/new-episodes";
import type { AnicliReleaseDetail, AnicliResolve } from "../src/lib/anicli/client";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const detail11 = {
  release: { id: 1, title: "Test", episodes_total: 13 },
  episodes: Array.from({ length: 11 }, (_, i) => ({
    ordinal: i + 1,
    title: `Ep ${i + 1}`,
  })),
} as AnicliReleaseDetail;

assert(
  listedEpisodesAvailable(detail11) === 11,
  "listed eps ignore declared season total 13 → 11",
);

assert(
  listedEpisodesAvailable({
    release: { id: 2, episodes_total: 12 },
    episodes: [],
  } as AnicliReleaseDetail) === 0,
  "empty episode list → 0 (do not seed from season plan)",
);

const resolved: AnicliResolve = {
  found: true,
  sources: [],
  episodes_available: [1, 2, 3, 4, 5, 6, 7, 8],
  episodes_total: 12,
};

assert(
  availableFromResolve(resolved) === 8,
  "resolve: ordinal list wins over declared episodes_total 12",
);

assert(
  availableFromResolve({
    found: true,
    sources: [],
    episodes_total: 12,
  }) === 0,
  "resolve without ordinals → 0 (avoid season-plan freeze)",
);

if (failed) {
  console.error(`\n${failed} invariant(s) failed`);
  process.exit(1);
}
console.log("\nall new-episode detect invariants ok");
