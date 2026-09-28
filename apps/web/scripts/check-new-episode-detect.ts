/**
 * Invariants for new-episode detection + cursor-after-delivery (Phase E).
 * Usage (from apps/web): npx tsx scripts/check-new-episode-detect.ts
 */
import {
  availableFromResolve,
  listedEpisodesAvailable,
} from "../src/lib/notifications/new-episodes";
import {
  canAdvanceCursorAfterFanout,
  classifyExternalDeliveryError,
  shouldAdvanceEpisodeCursor,
} from "../src/lib/notifications/external";
import type { AnicliReleaseDetail, AnicliResolve } from "../src/lib/anicli/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

// --- Phase E: cursor-after-delivery ---

assert(
  shouldAdvanceEpisodeCursor(false) === true,
  "cursor advances when no external pending",
);
assert(
  shouldAdvanceEpisodeCursor(true) === false,
  "cursor held while external fanout pending (e.g. Discord 429)",
);

assert(
  canAdvanceCursorAfterFanout([
    "delivered",
    "already_delivered",
    "permanent_skip",
    "no_recipient",
  ]) === true,
  "fanout settled (ok + skip + noop) → advance",
);
assert(
  canAdvanceCursorAfterFanout(["delivered", "transient_fail"]) === false,
  "any transient_fail → hold cursor",
);
assert(
  canAdvanceCursorAfterFanout(["no_recipient"]) === true,
  "no external recipients → advance",
);

assert(
  classifyExternalDeliveryError("telegram", "http_403") === "permanent",
  "TG http_403 is permanent skip",
);
assert(
  classifyExternalDeliveryError(
    "telegram",
    "http_403:Forbidden: bot was blocked by the user",
  ) === "permanent",
  "TG blocked-bot description is permanent skip",
);
assert(
  classifyExternalDeliveryError("discord", "dm_http_403:Cannot send messages") ===
    "permanent",
  "Discord dm 403 is permanent skip",
);
assert(
  classifyExternalDeliveryError("telegram", "no_token") === "transient",
  "missing bot token stays transient (retry after ops fix)",
);
assert(
  classifyExternalDeliveryError("discord", "http_429") === "transient",
  "Discord/TG 429 is transient (retry)",
);
assert(
  classifyExternalDeliveryError("discord", "msg_http_500:boom") === "transient",
  "5xx is transient (retry)",
);
assert(
  classifyExternalDeliveryError("telegram", "network") === "transient",
  "network error is transient (retry)",
);

// Source-order invariant: notifyWatchers → shouldAdvanceEpisodeCursor → upsertCursor.
const newEpisodesSrc = readFileSync(
  join(__dirname, "../src/lib/notifications/new-episodes.ts"),
  "utf8",
);
const fanoutThenCursor = [
  ...newEpisodesSrc.matchAll(
    /const sent = await notifyWatchers\([\s\S]*?shouldAdvanceEpisodeCursor\([\s\S]*?upsertCursor\(/g,
  ),
];
assert(
  fanoutThenCursor.length >= 2,
  "both ongoing + gap-fill paths: notifyWatchers → shouldAdvance → upsertCursor",
);

// Guard against regressing to cursor-before-fanout on advance paths.
assert(
  !/advanced \+= 1;\s*upsertCursor\(\{[\s\S]*?episodesKnown: available[\s\S]*?\}\);\s*const sent = await notifyWatchers/.test(
    newEpisodesSrc,
  ),
  "must not upsert episodesKnown before notifyWatchers on advance paths",
);

if (failed) {
  console.error(`\n${failed} invariant(s) failed`);
  process.exit(1);
}
console.log("\nall new-episode detect invariants ok");
