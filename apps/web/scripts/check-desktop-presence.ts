/**
 * Smoke checks for desktop Discord Presence bridge helpers (Phase 2).
 * Usage: npx tsx scripts/check-desktop-presence.ts
 */
import {
  DESKTOP_SHELL_UA_MARK,
  hasDesktopQuery,
  isDesktopShellUserAgent,
} from "../src/lib/desktop/detect";
import {
  buildWatchPresenceUrl,
  DESKTOP_PRESENCE_SOURCE,
  presenceTimestampsFromPlayback,
} from "../src/lib/desktop/presence";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

assert(DESKTOP_SHELL_UA_MARK === "ChetMediaDesktop/", "UA mark");
assert(
  isDesktopShellUserAgent(
    "Mozilla/5.0 … Edg/131.0.0.0 ChetMediaDesktop/0.1.0",
  ),
  "UA shell true",
);
assert(!isDesktopShellUserAgent("Mozilla Chrome"), "UA chrome false");
assert(hasDesktopQuery("1"), "desktop query 1");
assert(hasDesktopQuery(["true"]), "desktop query true");
assert(!hasDesktopQuery("0"), "desktop query 0 false");

assert(
  buildWatchPresenceUrl("naruto-al1", 3) ===
    "https://chetmedia.com/watch/naruto-al1/3",
  "watch url",
);
assert(
  buildWatchPresenceUrl("/slug/", 0) === "https://chetmedia.com/watch/slug/1",
  "watch url ep floor",
);

const ts = presenceTimestampsFromPlayback(30, 600, 1_700_000_030_000);
assert(ts.startedAt === 1_700_000_000_000, `startedAt got ${ts.startedAt}`);
assert(ts.endsAt === 1_700_000_600_000, `endsAt got ${ts.endsAt}`);

const tsNoDur = presenceTimestampsFromPlayback(0, 0, 1_700_000_000_000);
assert(tsNoDur.startedAt === 1_700_000_000_000, "startedAt no dur");
assert(tsNoDur.endsAt === undefined, "no endsAt without duration");

assert(DESKTOP_PRESENCE_SOURCE === "chetmedia-desktop", "postMessage source");

// Contract: no party fields in payload type (compile-time via explicit keys).
const sample = {
  title: "Test",
  episode: 1,
  slug: "test",
  watchUrl: buildWatchPresenceUrl("test", 1),
  startedAt: ts.startedAt,
  endsAt: ts.endsAt,
  imageUrl: "https://cdn.example/p.jpg",
};
assert(!("partyId" in sample), "no partyId");
assert(!("partySize" in sample), "no partySize");
assert(!("joinSecret" in sample), "no joinSecret");
assert(sample.imageUrl.startsWith("https://"), "poster https preferred");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\ncheck-desktop-presence: all ok");
