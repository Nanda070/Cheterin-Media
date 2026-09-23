import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Shared CSRF `state` for browser OAuth (Discord, Shikimori).
 *
 * `state` is not just a cookie echo: it carries the flow mode (`login` vs
 * account `link`) and is signed over the real actor + session id. A link
 * callback therefore only validates for the session that started it, so a
 * planted state cookie cannot attach the attacker's provider account to a
 * victim (and an impersonated admin cannot link on behalf of the target).
 */

export const OAUTH_STATE_MAX_AGE_SEC = 600;

/** `login` = sign in / sign up via provider. `link` = attach to an existing account. */
export type OAuthFlowMode = "login" | "link";

/** Real cookie-session actor the state is bound to (never the impersonated target). */
export type OAuthStateBinding = {
  actorId?: string | null;
  sessionId?: string | null;
};

export type OAuthStateCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
};

export function oauthStateCookieOptions(
  maxAge: number = OAUTH_STATE_MAX_AGE_SEC,
): OAuthStateCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

const STATE_VERSION = "v1";
const MODES: readonly OAuthFlowMode[] = ["login", "link"];

let cachedSecret: Buffer | null = null;

/**
 * HMAC key for state signatures. Falls back to a per-process random key when no
 * secret is configured: signatures then die with the process, which only costs
 * in-flight OAuth flows a retry (state lives 10 minutes anyway).
 */
function stateSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const configured = (
    process.env.OAUTH_STATE_SECRET ||
    process.env.AUTH_SECRET ||
    ""
  ).trim();
  cachedSecret = configured ? Buffer.from(configured, "utf8") : randomBytes(32);
  return cachedSecret;
}

function signState(parts: {
  mode: OAuthFlowMode;
  nonce: string;
  issuedAt: number;
  binding?: OAuthStateBinding;
}): string {
  const payload = [
    STATE_VERSION,
    parts.mode,
    parts.nonce,
    String(parts.issuedAt),
    parts.binding?.actorId || "",
    parts.binding?.sessionId || "",
  ].join("|");
  return createHmac("sha256", stateSecret()).update(payload).digest("base64url");
}

/**
 * One-time state: random nonce + flow mode + timestamp, signed over the actor
 * binding. Nothing identifying leaves the server — the provider only sees the
 * nonce and the signature.
 */
export function mintOAuthState(opts?: {
  mode?: OAuthFlowMode;
  binding?: OAuthStateBinding;
  now?: number;
}): string {
  const mode = opts?.mode ?? "login";
  const nonce = randomUUID().replace(/-/g, "");
  const issuedAt = Math.floor((opts?.now ?? Date.now()) / 1000);
  const sig = signState({ mode, nonce, issuedAt, binding: opts?.binding });
  return [STATE_VERSION, mode, nonce, String(issuedAt), sig].join(".");
}

type ParsedOAuthState = {
  mode: OAuthFlowMode;
  nonce: string;
  issuedAt: number;
  signature: string;
};

/** Structure-only parse (no signature / binding check). */
export function parseOAuthState(
  raw: string | null | undefined,
): ParsedOAuthState | null {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 5) return null;
  const [version, mode, nonce, issuedAt, signature] = parts;
  if (version !== STATE_VERSION) return null;
  if (!MODES.includes(mode as OAuthFlowMode)) return null;
  if (!nonce || !signature) return null;
  const ts = Number(issuedAt);
  if (!Number.isInteger(ts) || ts <= 0) return null;
  return { mode: mode as OAuthFlowMode, nonce, issuedAt: ts, signature };
}

/** Flow mode a callback is looking at, before it trusts anything about it. */
export function peekOAuthStateMode(
  raw: string | null | undefined,
): OAuthFlowMode | null {
  return parseOAuthState(raw)?.mode ?? null;
}

/**
 * Redirect to the provider authorize URL and attach the state cookie on the
 * same response (avoids relying on cookies() mutation + separate redirect).
 */
export function redirectWithOAuthState(
  authorizeUrl: string,
  cookieName: string,
  state: string,
): NextResponse {
  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set(cookieName, state, oauthStateCookieOptions());
  return res;
}

/** Clear state cookie on an existing response (callback success or failure). */
export function clearOAuthStateCookie(res: NextResponse, cookieName: string): void {
  res.cookies.set(cookieName, "", { ...oauthStateCookieOptions(0), maxAge: 0 });
}

/**
 * Constant-time compare of query `state` vs cookie value.
 * Missing either side → false.
 */
export function oauthStateMatches(
  expected: string | undefined | null,
  received: string | undefined | null,
): boolean {
  if (!expected || !received) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Read cookie state, then verify against the query param.
 * Caller should clear the cookie on the response they return.
 *
 * Double-submit only — route handlers must use {@link checkOAuthState} so the
 * flow mode and the actor binding are verified too.
 */
export function verifyOAuthState(
  cookieValue: string | undefined,
  queryState: string | null,
): boolean {
  return oauthStateMatches(cookieValue, queryState);
}

export type OAuthStateFailure =
  | "missing"
  | "cookie_mismatch"
  | "malformed"
  | "mode_mismatch"
  | "bad_signature"
  | "expired";

export type OAuthStateResult =
  | { ok: true; mode: OAuthFlowMode; nonce: string }
  | { ok: false; reason: OAuthStateFailure };

/**
 * Full callback-side validation: cookie double-submit, flow mode, signature
 * over the actor binding, and age.
 */
export function checkOAuthState(params: {
  cookieValue?: string | null;
  queryState?: string | null;
  expectMode: OAuthFlowMode;
  binding?: OAuthStateBinding;
  now?: number;
  maxAgeSec?: number;
}): OAuthStateResult {
  const { cookieValue, queryState, expectMode, binding } = params;
  if (!cookieValue || !queryState) return { ok: false, reason: "missing" };
  if (!oauthStateMatches(cookieValue, queryState)) {
    return { ok: false, reason: "cookie_mismatch" };
  }

  const parsed = parseOAuthState(queryState);
  if (!parsed) return { ok: false, reason: "malformed" };
  if (parsed.mode !== expectMode) return { ok: false, reason: "mode_mismatch" };

  const expectedSig = signState({
    mode: parsed.mode,
    nonce: parsed.nonce,
    issuedAt: parsed.issuedAt,
    binding: expectMode === "link" ? binding : undefined,
  });
  if (!oauthStateMatches(expectedSig, parsed.signature)) {
    return { ok: false, reason: "bad_signature" };
  }

  const nowSec = Math.floor((params.now ?? Date.now()) / 1000);
  const maxAge = params.maxAgeSec ?? OAUTH_STATE_MAX_AGE_SEC;
  if (nowSec - parsed.issuedAt > maxAge || parsed.issuedAt - nowSec > 60) {
    return { ok: false, reason: "expired" };
  }

  return { ok: true, mode: parsed.mode, nonce: parsed.nonce };
}

/** Minimal actor shape needed to bind a flow — real session, not the overlay. */
export type OAuthFlowActor = { id: string; sessionId: string } | null | undefined;

export type OAuthFlowDecision =
  | { kind: "login" }
  | { kind: "link"; binding: { actorId: string; sessionId: string } }
  | { kind: "blocked"; reason: "impersonating" | "auth_required" };

/**
 * Pick the flow for an OAuth start/callback.
 *
 * `actor` must come from `getActorUser()` — the real cookie session — so an
 * admin viewing the site as somebody else never links a provider onto the
 * target account. Read-only impersonation is refused outright: exit
 * impersonation first.
 */
export function resolveOAuthFlow(params: {
  actor?: OAuthFlowActor;
  impersonating?: boolean;
  /** Link-only entrypoints (no provider sign-in) set this. */
  requireActor?: boolean;
}): OAuthFlowDecision {
  if (params.impersonating) return { kind: "blocked", reason: "impersonating" };

  const actor = params.actor;
  if (!actor?.id || !actor.sessionId) {
    if (params.requireActor) return { kind: "blocked", reason: "auth_required" };
    return { kind: "login" };
  }

  return { kind: "link", binding: { actorId: actor.id, sessionId: actor.sessionId } };
}
