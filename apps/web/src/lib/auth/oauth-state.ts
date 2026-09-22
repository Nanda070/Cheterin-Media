import { randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/** Shared CSRF `state` for browser OAuth (Discord, Shikimori). */

export const OAUTH_STATE_MAX_AGE_SEC = 600;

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

/** Cryptographically random one-time state (UUID v4). */
export function mintOAuthState(): string {
  return randomUUID();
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
 */
export function verifyOAuthState(
  cookieValue: string | undefined,
  queryState: string | null,
): boolean {
  return oauthStateMatches(cookieValue, queryState);
}
