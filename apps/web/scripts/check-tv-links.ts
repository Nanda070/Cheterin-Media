/**
 * Smoke checks for TV path helpers (Phase 3).
 * Usage: npx tsx scripts/check-tv-links.ts
 */
import {
  defaultTvAuthNext,
  safeAuthNext,
} from "../src/lib/auth/safe-next";
import {
  mapPathToTv,
  tvHomeHref,
  tvLoginHref,
  tvSearchHref,
  tvTitleHref,
  tvWatchHref,
} from "../src/lib/tv/links";
import { hasTvQuery, isTvPath, isTvShellUserAgent } from "../src/lib/tv/detect";
import { moveTvFocus } from "../src/lib/tv/focus";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

assert(tvHomeHref() === "/tv", "tv home");
assert(tvHomeHref(2) === "/tv?page=2", "tv home page 2");
assert(tvTitleHref("naruto-al1") === "/tv/naruto-al1", "tv title href");
assert(tvWatchHref("naruto-al1", 3) === "/tv/naruto-al1/3", "tv watch href");
assert(tvSearchHref() === "/tv/search", "tv search href");
assert(tvSearchHref("jjk") === "/tv/search?q=jjk", "tv search href q");
assert(tvLoginHref() === "/tv/login", "tv login href");
assert(
  tvLoginHref("/tv/search") === "/tv/login?next=%2Ftv%2Fsearch",
  "tv login href with next",
);

assert(mapPathToTv("/") === "/tv", "map /");
assert(mapPathToTv("/catalog") === "/tv", "map catalog");
assert(mapPathToTv("/search") === "/tv/search", "map search");
assert(mapPathToTv("/login") === "/tv/login", "map login");
assert(mapPathToTv("/anime/foo-al1") === "/tv/foo-al1", "map anime");
assert(mapPathToTv("/watch/foo-al1/7") === "/tv/foo-al1/7", "map watch");
assert(mapPathToTv("/tv") === null, "map already tv");
assert(mapPathToTv("/settings") === "/tv", "map fallback settings→tv");

assert(isTvPath("/tv"), "isTvPath /tv");
assert(isTvPath("/tv/foo/1"), "isTvPath nested");
assert(!isTvPath("/catalog"), "isTvPath catalog false");
assert(hasTvQuery("1"), "hasTvQuery 1");
assert(hasTvQuery(["true"]), "hasTvQuery true");
assert(!hasTvQuery("0"), "hasTvQuery 0 false");
assert(isTvShellUserAgent("Mozilla ChetMediaTVShell/2"), "UA shell");
assert(!isTvShellUserAgent("Mozilla Chrome"), "UA chrome");
assert(
  isTvShellUserAgent(
    "Mozilla/5.0 (Linux; Android 12; SHIELD Android TV) ChetMediaTVShell/3",
  ),
  "UA shell android tv",
);

assert(defaultTvAuthNext() === "/tv", "default TV auth next");
assert(safeAuthNext("/tv", "/") === "/tv", "safe next /tv");
assert(safeAuthNext("/tv/search?q=a", "/") === "/tv/search?q=a", "safe next query");
assert(safeAuthNext("//evil.com", "/tv") === "/tv", "reject protocol-relative");
assert(safeAuthNext("https://evil.com", "/tv") === "/tv", "reject absolute");
assert(safeAuthNext("../x", "/tv") === "/tv", "reject relative traversal");
assert(safeAuthNext("", "/tv") === "/tv", "empty → fallback");
assert(safeAuthNext(null, "/tv") === "/tv", "null → fallback");

// TV Discord login must round-trip via ?next= (cookie set by /api/auth/discord).
assert(
  `/api/auth/discord?next=${encodeURIComponent(defaultTvAuthNext())}` ===
    "/api/auth/discord?next=%2Ftv",
  "discord oauth next=/tv",
);
assert(
  `/api/auth/discord?next=${encodeURIComponent("/tv/search")}` ===
    "/api/auth/discord?next=%2Ftv%2Fsearch",
  "discord oauth next=/tv/search",
);

// Spatial move math without DOM: stub focusables
const stubs = [0, 1, 2, 3, 4, 5].map((i) => {
  const el = {
    index: i,
    focus() {
      (globalThis as { __tvFocus?: number }).__tvFocus = i;
    },
    scrollIntoView() {},
  } as unknown as HTMLElement;
  return el;
});

// Monkey-patch focusTvIndex path via moveTvFocus — needs real focusables array.
// We only verify null when stuck at edge by using a fake list + patched focus.
const origFocus = stubs[0]!.focus;
void origFocus;

assert(
  moveTvFocus(stubs, 0, "ArrowLeft", 3) === null,
  "ArrowLeft at col0 stays",
);
assert(
  moveTvFocus(stubs, 0, "ArrowUp", 3) === null,
  "ArrowUp at row0 stays",
);
assert(
  moveTvFocus(stubs, 0, "ArrowRight", 3) === 1,
  "ArrowRight from 0 → 1",
);
assert(
  moveTvFocus(stubs, 1, "ArrowDown", 3) === 4,
  "ArrowDown from 1 → 4",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll TV link/focus checks passed.");
