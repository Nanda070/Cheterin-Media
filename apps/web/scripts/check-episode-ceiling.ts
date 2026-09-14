/**
 * Invariant checks for dead-provider episode ceiling recovery.
 * Usage (from apps/web): npx tsx scripts/check-episode-ceiling.ts
 */
import {
  mergeSelectableEpisodesTotal,
  selectableEpisodesTotal,
} from "../src/lib/watch/sources";
import {
  CATALOG_SLUG_REDIRECTS,
  resolveSlugRedirect,
} from "../src/lib/catalog/aliases";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- Dead-primary SSR under-report must not floor the selector ---
assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    playable: false,
    requestedEpisode: 1,
  }) === 9,
  "ongoing: Shikimori aired wins over URL episode when unplayable",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    playable: false,
    requestedEpisode: 1,
  }) === 10,
  "ongoing: provider list may only unlock aired+1 (not full planned cour)",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    playable: true,
    requestedEpisode: 10,
  }) === 10,
  "ongoing: playable aired+1 stays selectable",
);

// --- Client merge: never Math.min(ssrEp, limit) floor ---
assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: 9,
    playable: false,
    requestedEpisode: 1,
  }) === 9,
  "merge: raise under-reported SSR (URL ep) up to Shikimori aired",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 10,
    episodeLimit: 9,
    playable: false,
    requestedEpisode: 1,
  }) === 10,
  "merge: preserve SSR-proven aired+1 before resolve ordinals arrive",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 12,
    episodeLimit: 9,
    playable: false,
    requestedEpisode: 1,
  }) === 9,
  "merge: strip planned-cour ghost above aired+1",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: 9,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    playable: true,
    requestedEpisode: 1,
  }) === 10,
  "merge: resolve ordinals unlock aired+1 even from URL-ep SSR floor",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: null,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    playable: true,
    requestedEpisode: 1,
  }) === 10,
  "merge: without episodeLimit, provider ordinals raise the ceiling",
);

// --- Static alias for the known dead AL 10253 remap ---
assert(
  resolveSlugRedirect(
    "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253",
  ) === "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-kd62078",
  "alias: dead AL 10253 → kd62078",
);

assert(
  Boolean(
    CATALOG_SLUG_REDIRECTS[
      "ryoumin-0-nin-start-no-henkyou-ryoushu-sama-al10253"
    ],
  ),
  "alias map lists AL 10253 redirect",
);

if (failed) {
  console.error(`\n${failed} invariant(s) failed`);
  process.exit(1);
}
console.log("\nall episode-ceiling invariants ok");
