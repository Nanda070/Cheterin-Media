/**
 * Invariant checks for OAuth CSRF state helpers.
 * Usage (from apps/web): npx tsx scripts/check-oauth-state.ts
 */
import {
  mintOAuthState,
  oauthStateCookieOptions,
  oauthStateMatches,
  verifyOAuthState,
} from "../src/lib/auth/oauth-state";
import { DISCORD_OAUTH_STATE_COOKIE } from "../src/lib/discord/oauth-constants";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "../src/lib/shikimori/oauth-constants";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const a = mintOAuthState();
const b = mintOAuthState();
assert(typeof a === "string" && a.length >= 32, "mint produces UUID-like string");
assert(a !== b, "mint produces unique values");

assert(verifyOAuthState(a, a), "exact match accepted");
assert(!verifyOAuthState(a, b), "mismatch rejected");
assert(!verifyOAuthState(undefined, a), "missing cookie rejected");
assert(!verifyOAuthState(a, null), "missing query state rejected");
assert(!verifyOAuthState("", a), "empty cookie rejected");
assert(!verifyOAuthState(a, ""), "empty query rejected");
assert(!oauthStateMatches(a, a + "x"), "length mismatch rejected");

const opts = oauthStateCookieOptions();
assert(opts.httpOnly === true, "cookie httpOnly");
assert(opts.sameSite === "lax", "cookie sameSite=lax");
assert(opts.path === "/", "cookie path=/");
assert(opts.maxAge === 600, "cookie maxAge 600s");

assert(
  DISCORD_OAUTH_STATE_COOKIE === "chetmedia_discord_oauth_state",
  "Discord cookie name stable",
);
assert(
  SHIKIMORI_OAUTH_STATE_COOKIE === "chetmedia_shiki_oauth_state",
  "Shikimori cookie name stable",
);

// Coverage checklist (routes must mint+verify via shared helpers — static grep)
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "src", "app", "api", "auth");
const files: Array<{ path: string; mustInclude: string[] }> = [
  {
    path: join(root, "discord", "route.ts"),
    mustInclude: ["mintOAuthState", "redirectWithOAuthState", "DISCORD_OAUTH_STATE_COOKIE", "state"],
  },
  {
    path: join(root, "discord", "callback", "route.ts"),
    mustInclude: ["verifyOAuthState", "clearOAuthStateCookie", "DISCORD_OAUTH_STATE_COOKIE"],
  },
  {
    path: join(root, "shikimori", "route.ts"),
    mustInclude: ["mintOAuthState", "redirectWithOAuthState", "SHIKIMORI_OAUTH_STATE_COOKIE"],
  },
  {
    path: join(root, "shikimori", "callback", "route.ts"),
    mustInclude: ["verifyOAuthState", "clearOAuthStateCookie", "SHIKIMORI_OAUTH_STATE_COOKIE"],
  },
];

for (const f of files) {
  const src = readFileSync(f.path, "utf8");
  for (const needle of f.mustInclude) {
    assert(src.includes(needle), `${f.path.replace(/\\/g, "/")} includes ${needle}`);
  }
}

const tgStart = readFileSync(join(root, "telegram", "route.ts"), "utf8");
const tgCb = readFileSync(join(root, "telegram", "callback", "route.ts"), "utf8");
assert(
  tgStart.includes("settings?tab=links") && tgCb.includes("settings?tab=links"),
  "Telegram Login Widget routes retired (redirect only; no OAuth state needed)",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall oauth-state checks passed");
