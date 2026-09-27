/**
 * Invariant checks for HLS playlist URI rewriter (AUDIT-PLAN D10):
 *   - EXT-X-KEY / MAP / MEDIA / I-FRAME-STREAM-INF URI= → /api/proxy/hls
 *   - relative URIs resolve against playlist base
 *   - disallowed / ad hosts drop the tag (no upstream leak)
 *   - plain segment lines still proxied
 *   - METHOD=NONE KEY without URI passes through
 *   - route uses rewriteHlsPlaylist (not inline rewriter)
 *
 * Usage (from apps/web): npx tsx scripts/check-hls-playlist-rewrite.ts
 *                         npm run check:hls-playlist
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  HLS_URI_ATTR_TAGS,
  proxyHlsUrl,
  rewriteHlsPlaylist,
  rewriteTagUriAttributes,
} from "../src/lib/proxy/hls-playlist-rewrite";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const BASE = "https://cdn.libria.fun/videos/media/hls/master.m3u8";
const ALLOWED_HOST = "cdn.libria.fun";
const SEG = `https://${ALLOWED_HOST}/videos/media/hls/seg000.ts`;
const KEY = `https://${ALLOWED_HOST}/videos/media/hls/key.key`;
const MAP = `https://${ALLOWED_HOST}/videos/media/hls/init.mp4`;
const AUDIO = `https://${ALLOWED_HOST}/videos/media/hls/audio.m3u8`;
const IFRAME = `https://${ALLOWED_HOST}/videos/media/hls/iframe.m3u8`;

function expectProxy(absolute: string): string {
  return `/api/proxy/hls?url=${encodeURIComponent(absolute)}`;
}

// ---------------------------------------------------------------------------
// proxyHlsUrl
// ---------------------------------------------------------------------------

assert(proxyHlsUrl(SEG) === expectProxy(SEG), "allowed segment → proxy");
assert(proxyHlsUrl("https://evil.example/x.ts") === null, "foreign host → null");
assert(proxyHlsUrl("https://cdn.libria.fun/ads/preroll.ts") === null, "ad path → null");
assert(proxyHlsUrl("https://127.0.0.1/x.ts") === null, "loopback → null");

// ---------------------------------------------------------------------------
// rewriteTagUriAttributes — KEY / MAP / MEDIA / I-FRAME-STREAM-INF
// ---------------------------------------------------------------------------

const base = new URL(BASE);

{
  const line = `#EXT-X-KEY:METHOD=AES-128,URI="${KEY}",IV=0x1`;
  const out = rewriteTagUriAttributes(line, base);
  assert(out !== null && out.includes(expectProxy(KEY)), "KEY URI rewritten");
  assert(out !== null && !out.includes(`URI="${KEY}"`), "KEY upstream URI gone");
  assert(out !== null && out.includes("METHOD=AES-128"), "KEY METHOD kept");
  assert(out !== null && out.includes("IV=0x1"), "KEY IV kept");
}

{
  const line = `#EXT-X-MAP:URI="${MAP}",BYTERANGE="1280@0"`;
  const out = rewriteTagUriAttributes(line, base);
  assert(out !== null && out.includes(expectProxy(MAP)), "MAP URI rewritten");
  assert(out !== null && out.includes('BYTERANGE="1280@0"'), "MAP BYTERANGE kept");
}

{
  const line = `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",NAME="ja",DEFAULT=YES,URI="${AUDIO}"`;
  const out = rewriteTagUriAttributes(line, base);
  assert(out !== null && out.includes(expectProxy(AUDIO)), "MEDIA URI rewritten");
  assert(out !== null && out.includes("TYPE=AUDIO"), "MEDIA TYPE kept");
}

{
  const line = `#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=30000,URI="${IFRAME}"`;
  const out = rewriteTagUriAttributes(line, base);
  assert(out !== null && out.includes(expectProxy(IFRAME)), "I-FRAME-STREAM-INF URI rewritten");
}

{
  const line = `#EXT-X-KEY:METHOD=AES-128,URI="https://evil.example/key.key"`;
  assert(rewriteTagUriAttributes(line, base) === null, "disallowed KEY → drop");
}

{
  const line = `#EXT-X-KEY:METHOD=NONE`;
  assert(rewriteTagUriAttributes(line, base) === line, "METHOD=NONE KEY unchanged");
}

{
  // relative URI
  const line = `#EXT-X-KEY:METHOD=AES-128,URI="key.key"`;
  const out = rewriteTagUriAttributes(line, base);
  const abs = new URL("key.key", base).toString();
  assert(out !== null && out.includes(expectProxy(abs)), "relative KEY resolved + proxied");
}

{
  // unquoted URI
  const line = `#EXT-X-MAP:URI=init.mp4`;
  const out = rewriteTagUriAttributes(line, base);
  const abs = new URL("init.mp4", base).toString();
  assert(out !== null && out.includes(expectProxy(abs)), "unquoted MAP URI rewritten");
}

assert(
  HLS_URI_ATTR_TAGS.includes("EXT-X-KEY") &&
    HLS_URI_ATTR_TAGS.includes("EXT-X-MAP") &&
    HLS_URI_ATTR_TAGS.includes("EXT-X-MEDIA") &&
    HLS_URI_ATTR_TAGS.includes("EXT-X-I-FRAME-STREAM-INF"),
  "URI-attr tag list covers KEY/MAP/MEDIA/I-FRAME-STREAM-INF",
);

// ---------------------------------------------------------------------------
// rewriteHlsPlaylist — fixture
// ---------------------------------------------------------------------------

const fixture = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-TARGETDURATION:6
#EXT-X-KEY:METHOD=AES-128,URI="key.key",IV=0xAABB
#EXT-X-MAP:URI="init.mp4"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",NAME="ja",URI="audio.m3u8"
#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=20000,URI="iframe.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=800000,AUDIO="aac"
variant.m3u8
#EXTINF:6.0,
seg000.ts
#EXT-X-DATERANGE:ID="ad1",CLASS="ad",START-DATE="2020-01-01T00:00:00Z"
https://cdn.libria.fun/ads/preroll.ts
#EXT-X-CUE-OUT:DURATION=15
#EXT-X-KEY:METHOD=AES-128,URI="https://evil.example/steal.key"
#EXTINF:6.0,
https://evil.example/seg.ts
#EXT-X-KEY:METHOD=NONE
#EXTINF:6.0,
seg001.ts
`;

const rewritten = rewriteHlsPlaylist(fixture, BASE);

assert(rewritten.includes("#EXTM3U"), "keeps header");
assert(rewritten.includes("#EXT-X-VERSION:6"), "keeps version");
assert(!rewritten.includes("URI=\"key.key\""), "relative KEY not left raw");
assert(
  rewritten.includes(expectProxy(new URL("key.key", BASE).toString())),
  "KEY proxied in playlist",
);
assert(
  rewritten.includes(expectProxy(new URL("init.mp4", BASE).toString())),
  "MAP proxied in playlist",
);
assert(
  rewritten.includes(expectProxy(new URL("audio.m3u8", BASE).toString())),
  "MEDIA proxied in playlist",
);
assert(
  rewritten.includes(expectProxy(new URL("iframe.m3u8", BASE).toString())),
  "I-FRAME-STREAM-INF proxied in playlist",
);
assert(
  rewritten.includes(expectProxy(new URL("variant.m3u8", BASE).toString())),
  "variant URI line proxied",
);
assert(
  rewritten.includes(expectProxy(new URL("seg000.ts", BASE).toString())),
  "segment URI line proxied",
);
assert(
  rewritten.includes(expectProxy(new URL("seg001.ts", BASE).toString())),
  "post-NONE segment proxied",
);
assert(rewritten.includes("#EXT-X-KEY:METHOD=NONE"), "METHOD=NONE kept");
assert(!rewritten.includes("evil.example"), "disallowed URLs fully dropped");
assert(!rewritten.includes("/ads/preroll"), "ad segment dropped");
assert(!rewritten.includes("EXT-X-CUE-OUT"), "CUE-OUT stripped");
assert(!rewritten.includes("CLASS=\"ad\""), "ad DATERANGE stripped");

// SESSION-KEY / PART / PRELOAD-HINT
{
  const extra = `#EXTM3U
#EXT-X-SESSION-KEY:METHOD=AES-128,URI="https://${ALLOWED_HOST}/sk.key"
#EXT-X-PART:DURATION=1.0,URI="https://${ALLOWED_HOST}/part0.m4s",INDEPENDENT=YES
#EXT-X-PRELOAD-HINT:TYPE=PART,URI="https://${ALLOWED_HOST}/part1.m4s"
`;
  const out = rewriteHlsPlaylist(extra, BASE);
  assert(out.includes(expectProxy(`https://${ALLOWED_HOST}/sk.key`)), "SESSION-KEY proxied");
  assert(out.includes(expectProxy(`https://${ALLOWED_HOST}/part0.m4s`)), "PART proxied");
  assert(out.includes(expectProxy(`https://${ALLOWED_HOST}/part1.m4s`)), "PRELOAD-HINT proxied");
}

// ---------------------------------------------------------------------------
// Source wiring: route imports rewriteHlsPlaylist; no inline rewritePlaylist
// ---------------------------------------------------------------------------

const routePath = join(process.cwd(), "src/app/api/proxy/hls/route.ts");
const routeSrc = readFileSync(routePath, "utf8");
assert(
  routeSrc.includes('from "@/lib/proxy/hls-playlist-rewrite"'),
  "route imports hls-playlist-rewrite",
);
assert(routeSrc.includes("rewriteHlsPlaylist"), "route calls rewriteHlsPlaylist");
assert(
  !/\bfunction\s+rewritePlaylist\b/.test(routeSrc),
  "route has no inline rewritePlaylist",
);

// ---------------------------------------------------------------------------

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll HLS playlist rewrite checks passed.");
