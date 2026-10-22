/**
 * Invariant checks for episode selector ceiling (player max, not Shikimori).
 * Usage (from apps/web): npx tsx scripts/check-episode-ceiling.ts
 */
import {
  episodeWithinShikimoriBounds,
  mergeSelectableEpisodesTotal,
  selectableEpisodesTotal,
  shouldEnrichEpisodeCeilingFromSecondaries,
} from "../src/lib/watch/sources";
import {
  episodeSpanIsStale,
  mergeEpisodeSpans,
  secondarySeenAt,
  spanKey,
  spanMapPlayable,
  SPAN_PROVIDER_MAX_AGE_MS,
} from "../src/lib/watch/episode-spans";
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

// --- Selector = OUR players max, never Shikimori aired / aired+1 ---
assert(
  selectableEpisodesTotal({
    shikimoriAired: 15,
    isOngoing: true,
    playable: false,
    requestedEpisode: 1,
  }) === 0,
  "ongoing: Shikimori aired alone must not inflate the selector",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 15,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    playable: false,
    requestedEpisode: 1,
  }) === 14,
  "ongoing: Shiki 15 + players max 14 → selector 14",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    playable: false,
    requestedEpisode: 1,
  }) === 12,
  "ongoing: provider ordinal max wins (not Shikimori aired / aired+1)",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    declared: 12,
    playable: false,
    requestedEpisode: 1,
  }) === 12,
  "ongoing: provider declared fills in when ordinals are absent",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 9,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    playable: true,
    requestedEpisode: 10,
  }) === 10,
  "ongoing: playable episode stays selectable with ordinals",
);

// --- Client merge: never raise to Shikimori; ordinals are exact ---
assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: 15,
    playable: false,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 1,
  "merge: do not raise URL-ep SSR floor up to Shikimori aired",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 14,
    episodeLimit: 15,
    playable: false,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 14,
  "merge: preserve provider-proven SSR total before resolve ordinals arrive",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 15,
    episodeLimit: 15,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    playable: false,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 14,
  "merge: clamp Shikimori-inflated previous down to player ordinal max",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: 15,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    playable: true,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 14,
  "merge: resolve ordinals raise URL-ep SSR floor to player max",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    episodeLimit: null,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    playable: true,
    requestedEpisode: 1,
  }) === 10,
  "merge: without episodeLimit, provider ordinals still set the ceiling",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 1,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 14],
    playable: true,
    requestedEpisode: 3,
    isOngoing: true,
  }) === 14,
  "merge: never floor to URL episode when another player listed more",
);

// --- Long-runner short AniLibria pack (One Piece al10290: 12 vs ~1180) ---
assert(
  shouldEnrichEpisodeCeilingFromSecondaries({
    providerOrdinalMax: 12,
    shikimoriAired: 1180,
  }) === true,
  "One Piece: AL 12 + Shiki 1180 → enrich from Kodik/secondaries",
);

assert(
  shouldEnrichEpisodeCeilingFromSecondaries({
    providerOrdinalMax: 12,
    shikimoriAired: 12,
  }) === false,
  "short cour: AL 12 + Shiki 12 → do not enrich",
);

assert(
  shouldEnrichEpisodeCeilingFromSecondaries({
    providerOrdinalMax: 100,
    shikimoriAired: 1180,
  }) === false,
  "already-long AL list (>48) → skip enrich heuristic",
);

assert(
  selectableEpisodesTotal({
    shikimoriAired: 1180,
    isOngoing: true,
    declared: 1180,
    playable: false,
    requestedEpisode: 0,
  }) === 1180,
  "ongoing: secondary declared alone (after dropping short AL ordinals) sets ceiling",
);

assert(
  episodeWithinShikimoriBounds({
    shikimoriAired: 1180,
    shikimoriTotal: 0,
    episode: 1064,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  }) === true,
  "bounds: One Piece ep 1064 allowed despite AL only listing 1–12",
);

assert(
  episodeWithinShikimoriBounds({
    shikimoriAired: 12,
    episode: 20,
    isOngoing: true,
    availableOrdinals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  }) === false,
  "bounds: short cour still rejects episode above provider list",
);

// --- Edgerunners 2: AniLibria lists 1–2, Kodik already plays 1–10 ---
const EDGE2_AL = [1, 2];
assert(
  selectableEpisodesTotal({
    isOngoing: true,
    declared: 12,
    availableOrdinals: EDGE2_AL,
    providerPlayable: 10,
    playable: false,
    requestedEpisode: 0,
  }) === 10,
  "title: Kodik playable span lifts a short AniLibria list (2 → 10), planned 12 ignored",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 10,
    availableOrdinals: [],
    declared: 12,
    providerPlayable: 10,
    playable: true,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 10,
  "player: skip-AL resolve with playable 10 does not jump to planned 12",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 2,
    availableOrdinals: EDGE2_AL,
    declared: 12,
    providerPlayable: 10,
    playable: true,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 10,
  "TV: full resolve (AL ordinals + playable) agrees with the title page",
);

assert(
  mergeSelectableEpisodesTotal({
    previous: 2,
    availableOrdinals: [],
    declared: 10,
    playable: true,
    requestedEpisode: 1,
    isOngoing: true,
  }) === 10,
  "player: old bridge without episodes_playable still uses declared",
);

assert(
  episodeWithinShikimoriBounds({
    shikimoriAired: 2,
    episode: 5,
    isOngoing: true,
    availableOrdinals: EDGE2_AL,
    providerPlayable: 10,
  }) === true,
  "bounds: /watch/…al10364/5 is playable on Kodik — must not 404",
);

assert(
  episodeWithinShikimoriBounds({
    shikimoriAired: 2,
    episode: 11,
    isOngoing: true,
    availableOrdinals: EDGE2_AL,
    providerPlayable: 10,
  }) === false,
  "bounds: episode above every provider span still 404s",
);

// --- Span store merge ---
const T0 = 1_000_000_000_000;
let spans = mergeEpisodeSpans({}, { anilibria: 2 }, T0);
spans = mergeEpisodeSpans(spans, { kodik: 10 }, T0 + 1000);
assert(spanMapPlayable(spans, T0 + 2000) === 10, "spans: AL 2 + Kodik 10 → 10");
spans = mergeEpisodeSpans(spans, { alloha: 0, collaps: null }, T0 + 3000);
assert(
  spans.kodik?.n === 10 && !("alloha" in spans),
  "spans: resolve missing a provider keeps its last span; zero/null ignored",
);
assert(
  spanMapPlayable(
    { kodik: { n: 10, at: T0 }, anilibria: { n: 3, at: T0 + SPAN_PROVIDER_MAX_AGE_MS } },
    T0 + SPAN_PROVIDER_MAX_AGE_MS + 1,
  ) === 3,
  "spans: a provider unseen for 7 days no longer raises the ceiling",
);
assert(
  episodeSpanIsStale(T0, true, T0 + 31 * 60 * 1000) &&
    !episodeSpanIsStale(T0, false, T0 + 31 * 60 * 1000),
  "spans: ongoing refreshes after 30 min, released after 24 h",
);

// AniLibria's listing is rewritten on every render: it must not make a title
// that Kodik was never asked about look fresh (Edgerunners 2 stayed at 2).
const alOnly = mergeEpisodeSpans({}, { anilibria: 2 }, T0);
assert(secondarySeenAt(alOnly) === 0, "spans: AL-only row has no secondary sighting");
assert(
  episodeSpanIsStale(secondarySeenAt(alOnly), true, T0 + 1000),
  "spans: AL-only row is stale for the Kodik probe",
);
assert(
  secondarySeenAt(mergeEpisodeSpans(alOnly, { kodik: 10 }, T0 + 5000)) === T0 + 5000,
  "spans: Kodik sighting is tracked separately",
);

// --- Store key: Shikimori id when known, catalog id when not ---
assert(spanKey("61990", "al10364") === "s:61990", "key: Shikimori id wins");
assert(spanKey(undefined, "al10364") === "c:al10364", "key: AL-only title (no Shikimori match) still gets a row");
assert(spanKey(null, "AL10364") === "c:al10364", "key: catalog id is case-folded");
assert(spanKey("", "not-an-id") === null, "key: junk ids give no row");
assert(spanKey(0, null) === null, "key: nothing known → no row");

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
