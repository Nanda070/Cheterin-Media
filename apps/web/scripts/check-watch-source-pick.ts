/**
 * TV residual: preferNative HLS vs iframe source picker.
 * Usage: npx tsx scripts/check-watch-source-pick.ts
 */
import type { WatchSource } from "../src/lib/watch/sources";
import {
  isIframe,
  pickDefaultSource,
} from "../src/lib/watch/pick-source";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function src(
  partial: Partial<WatchSource> & Pick<WatchSource, "provider" | "type" | "url">,
): WatchSource {
  return {
    id: partial.id ?? `${partial.provider}-${partial.type}`,
    quality: partial.quality ?? 1080,
    voiceLabel: partial.voiceLabel ?? null,
    translation: partial.translation ?? null,
    ...partial,
  } as WatchSource;
}

const allohaIframe = src({
  provider: "alloha",
  type: "iframe",
  url: "https://alloha.tv/embed/1",
});
const anilibriaHls = src({
  provider: "anilibria",
  type: "hls",
  url: "https://example.com/a.m3u8",
});
const kodikIframe = src({
  provider: "kodik",
  type: "iframe",
  url: "https://kodik.info/e/1",
});
const kodikHls = src({
  provider: "kodik",
  type: "hls",
  url: "https://example.com/k.m3u8",
});

assert(isIframe(allohaIframe), "iframe detected");
assert(!isIframe(anilibriaHls), "hls not iframe");

const mixed = [allohaIframe, anilibriaHls, kodikIframe];
const desktopIdx = pickDefaultSource(mixed);
assert(
  mixed[desktopIdx]?.provider === "anilibria",
  "desktop default prefers anilibria among mixed",
);

const tvIdx = pickDefaultSource(mixed, undefined, { preferNative: true });
assert(
  !isIframe(mixed[tvIdx]!),
  "preferNative never picks iframe when native exists",
);
assert(
  mixed[tvIdx]?.provider === "anilibria",
  "preferNative picks anilibria HLS",
);

const iframeOnly = [allohaIframe, kodikIframe];
const tvIframeOnly = pickDefaultSource(iframeOnly, undefined, {
  preferNative: true,
});
assert(
  isIframe(iframeOnly[tvIframeOnly]!),
  "preferNative falls back to iframe when no native",
);

const sameProvider = [kodikIframe, kodikHls];
const tvSame = pickDefaultSource(sameProvider, undefined, { preferNative: true });
assert(
  sameProvider[tvSame]?.type === "hls",
  "preferNative picks HLS inside same provider pool",
);

assert(pickDefaultSource([]) === 0, "empty sources → 0");

const playerSrc = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "../src/components/watch-player.tsx"),
  "utf8",
);
assert(
  playerSrc.includes('from "@/lib/watch/pick-source"'),
  "watch-player imports pick-source",
);
assert(
  playerSrc.includes("preferNativeSources"),
  "watch-player exposes preferNativeSources",
);

const tvWatch = require("node:fs").readFileSync(
  require("node:path").join(
    __dirname,
    "../src/app/tv/[slug]/[episode]/page.tsx",
  ),
  "utf8",
);
assert(
  /\bpreferNativeSources\b/.test(tvWatch),
  "TV watch page passes preferNativeSources",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll watch source pick checks passed.");
