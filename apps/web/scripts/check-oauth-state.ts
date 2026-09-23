/**
 * Invariant checks for OAuth CSRF state helpers + actor-bound link flows (D1).
 * Usage (from apps/web): npx tsx scripts/check-oauth-state.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  checkOAuthState,
  mintOAuthState,
  oauthStateCookieOptions,
  oauthStateMatches,
  parseOAuthState,
  peekOAuthStateMode,
  resolveOAuthFlow,
  verifyOAuthState,
  OAUTH_STATE_MAX_AGE_SEC,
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

// ---------------------------------------------------------------- mint / parse

const a = mintOAuthState();
const b = mintOAuthState();
assert(typeof a === "string" && a.length >= 32, "mint produces opaque string");
assert(a !== b, "mint produces unique values");
assert(peekOAuthStateMode(a) === "login", "mint defaults to login mode");
assert(
  peekOAuthStateMode(mintOAuthState({ mode: "link" })) === "link",
  "mint carries link mode",
);
assert(parseOAuthState("nope") === null, "garbage state does not parse");
assert(parseOAuthState(null) === null, "missing state does not parse");
assert(
  !a.includes("|") && a.split(".").length === 5,
  "state is dot-delimited v1.mode.nonce.ts.sig",
);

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

// ------------------------------------------------- login flow state validation

const loginState = mintOAuthState({ mode: "login" });
assert(
  checkOAuthState({
    cookieValue: loginState,
    queryState: loginState,
    expectMode: "login",
  }).ok,
  "login state validates on login callback",
);

const loginOnLink = checkOAuthState({
  cookieValue: loginState,
  queryState: loginState,
  expectMode: "link",
  binding: { actorId: "actor-1", sessionId: "sess-1" },
});
assert(
  !loginOnLink.ok && loginOnLink.reason === "mode_mismatch",
  "login state rejected by link callback (flows are split)",
);

// -------------------------------------------- link flow: bound to actor+session

const ACTOR = { actorId: "actor-1", sessionId: "sess-1" };
const linkState = mintOAuthState({ mode: "link", binding: ACTOR });

assert(
  checkOAuthState({
    cookieValue: linkState,
    queryState: linkState,
    expectMode: "link",
    binding: ACTOR,
  }).ok,
  "link state validates for the actor+session that minted it",
);

const otherActor = checkOAuthState({
  cookieValue: linkState,
  queryState: linkState,
  expectMode: "link",
  binding: { actorId: "actor-2", sessionId: "sess-1" },
});
assert(
  !otherActor.ok && otherActor.reason === "bad_signature",
  "link state rejected for a different actor id (no cross-account link)",
);

const otherSession = checkOAuthState({
  cookieValue: linkState,
  queryState: linkState,
  expectMode: "link",
  binding: { actorId: "actor-1", sessionId: "sess-2" },
});
assert(
  !otherSession.ok && otherSession.reason === "bad_signature",
  "link state rejected for a different session id (state is not cookie-only)",
);

const noBinding = checkOAuthState({
  cookieValue: linkState,
  queryState: linkState,
  expectMode: "link",
});
assert(
  !noBinding.ok && noBinding.reason === "bad_signature",
  "link state rejected when the callback has no actor binding",
);

const linkStateNoCookie = checkOAuthState({
  cookieValue: undefined,
  queryState: linkState,
  expectMode: "link",
  binding: ACTOR,
});
assert(
  !linkStateNoCookie.ok && linkStateNoCookie.reason === "missing",
  "link callback still requires the state cookie",
);

const cookieMismatch = checkOAuthState({
  cookieValue: mintOAuthState({ mode: "link", binding: ACTOR }),
  queryState: linkState,
  expectMode: "link",
  binding: ACTOR,
});
assert(
  !cookieMismatch.ok && cookieMismatch.reason === "cookie_mismatch",
  "cookie/query double-submit still enforced",
);

const [v, mode, nonce, ts, sig] = linkState.split(".");
const tamperedNonce = [v, mode, nonce.slice(0, -1) + "z", ts, sig].join(".");
const tamperedNonceCheck = checkOAuthState({
  cookieValue: tamperedNonce,
  queryState: tamperedNonce,
  expectMode: "link",
  binding: ACTOR,
});
assert(
  !tamperedNonceCheck.ok && tamperedNonceCheck.reason === "bad_signature",
  "tampered nonce rejected (signature covers the payload)",
);

const loginParts = loginState.split(".");
const relabelled = ["v1", "link", loginParts[2], loginParts[3], loginParts[4]].join(".");
const relabelledCheck = checkOAuthState({
  cookieValue: relabelled,
  queryState: relabelled,
  expectMode: "link",
  binding: ACTOR,
});
assert(
  !relabelledCheck.ok && relabelledCheck.reason === "bad_signature",
  "login state relabelled as link rejected (mode is signed)",
);

const malformed = "v1.link.only-three";
const malformedCheck = checkOAuthState({
  cookieValue: malformed,
  queryState: malformed,
  expectMode: "link",
  binding: ACTOR,
});
assert(
  !malformedCheck.ok && malformedCheck.reason === "malformed",
  "malformed state rejected",
);

// ------------------------------------------------------------------- state age

const now = Date.now();
const fresh = mintOAuthState({
  mode: "link",
  binding: ACTOR,
  now: now - (OAUTH_STATE_MAX_AGE_SEC - 5) * 1000,
});
assert(
  checkOAuthState({
    cookieValue: fresh,
    queryState: fresh,
    expectMode: "link",
    binding: ACTOR,
    now,
  }).ok,
  "state just inside max age accepted",
);

const stale = mintOAuthState({
  mode: "link",
  binding: ACTOR,
  now: now - (OAUTH_STATE_MAX_AGE_SEC + 30) * 1000,
});
const staleCheck = checkOAuthState({
  cookieValue: stale,
  queryState: stale,
  expectMode: "link",
  binding: ACTOR,
  now,
});
assert(
  !staleCheck.ok && staleCheck.reason === "expired",
  "state past max age rejected",
);

const future = mintOAuthState({ mode: "link", binding: ACTOR, now: now + 600_000 });
const futureCheck = checkOAuthState({
  cookieValue: future,
  queryState: future,
  expectMode: "link",
  binding: ACTOR,
  now,
});
assert(
  !futureCheck.ok && futureCheck.reason === "expired",
  "future-dated state rejected",
);

// ------------------------------------------------- flow resolution (D1 core)

const guest = resolveOAuthFlow({ actor: null });
assert(guest.kind === "login", "guest starts the login flow");

const guestLinkOnly = resolveOAuthFlow({ actor: null, requireActor: true });
assert(
  guestLinkOnly.kind === "blocked" && guestLinkOnly.reason === "auth_required",
  "link-only entrypoint refuses guests",
);

const signedIn = resolveOAuthFlow({
  actor: { id: "actor-1", sessionId: "sess-1" },
});
assert(
  signedIn.kind === "link" &&
    signedIn.binding.actorId === "actor-1" &&
    signedIn.binding.sessionId === "sess-1",
  "signed-in actor links, bound to actor+session",
);

const impersonatingLink = resolveOAuthFlow({
  actor: { id: "admin-1", sessionId: "sess-admin" },
  impersonating: true,
  requireActor: true,
});
assert(
  impersonatingLink.kind === "blocked" &&
    impersonatingLink.reason === "impersonating",
  "link blocked while impersonating (read-only)",
);

const impersonatingLogin = resolveOAuthFlow({
  actor: { id: "admin-1", sessionId: "sess-admin" },
  impersonating: true,
});
assert(
  impersonatingLogin.kind === "blocked" &&
    impersonatingLogin.reason === "impersonating",
  "callback blocked while impersonating (no silent login fallback)",
);

const brokenActor = resolveOAuthFlow({
  actor: { id: "actor-1", sessionId: "" },
  requireActor: true,
});
assert(
  brokenActor.kind === "blocked" && brokenActor.reason === "auth_required",
  "actor without a session id cannot link",
);

// ------------------------------------- route coverage checklist (static grep)

const root = join(__dirname, "..", "src", "app", "api", "auth");

const files: Array<{ path: string; mustInclude: string[]; mustNotInclude?: string[] }> = [
  {
    path: join(root, "discord", "route.ts"),
    mustInclude: [
      "mintOAuthState",
      "redirectWithOAuthState",
      "DISCORD_OAUTH_STATE_COOKIE",
      "resolveOAuthFlow",
      "getActorUser",
      'mode: "login"',
    ],
  },
  {
    path: join(root, "discord", "link", "route.ts"),
    mustInclude: [
      "mintOAuthState",
      "redirectWithOAuthState",
      "DISCORD_OAUTH_STATE_COOKIE",
      "resolveOAuthFlow",
      "getActorUser",
      "requireActor: true",
      'mode: "link"',
      "binding: flow.binding",
    ],
  },
  {
    path: join(root, "discord", "callback", "route.ts"),
    mustInclude: [
      "checkOAuthState",
      "clearOAuthStateCookie",
      "DISCORD_OAUTH_STATE_COOKIE",
      "resolveOAuthFlow",
      "getActorUser",
      "impersonating",
      "flow.binding.actorId",
    ],
    // No cookie-only state check, and never link onto the effective (possibly
    // impersonated) user.
    mustNotInclude: ["verifyOAuthState(", "current.id"],
  },
  {
    path: join(root, "shikimori", "route.ts"),
    mustInclude: [
      "mintOAuthState",
      "redirectWithOAuthState",
      "SHIKIMORI_OAUTH_STATE_COOKIE",
      "resolveOAuthFlow",
      "getActorUser",
      "requireActor: true",
      'mode: "link"',
    ],
  },
  {
    path: join(root, "shikimori", "callback", "route.ts"),
    mustInclude: [
      "checkOAuthState",
      "clearOAuthStateCookie",
      "SHIKIMORI_OAUTH_STATE_COOKIE",
      "resolveOAuthFlow",
      "getActorUser",
      "requireActor: true",
      "flow.binding.actorId",
    ],
    mustNotInclude: ["verifyOAuthState(", "saveShikimoriOAuthForUser(user.id"],
  },
];

for (const f of files) {
  const rel = f.path.replace(/\\/g, "/").split("/api/auth/")[1];
  assert(existsSync(f.path), `api/auth/${rel} exists`);
  if (!existsSync(f.path)) continue;
  const src = readFileSync(f.path, "utf8");
  for (const needle of f.mustInclude) {
    assert(src.includes(needle), `api/auth/${rel} includes ${needle}`);
  }
  for (const needle of f.mustNotInclude ?? []) {
    assert(!src.includes(needle), `api/auth/${rel} does not include ${needle}`);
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
