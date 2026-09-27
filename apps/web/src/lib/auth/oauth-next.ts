import type { NextResponse } from "next/server";
import { safeAuthNext } from "@/lib/auth/safe-next";
import {
  DISCORD_OAUTH_NEXT_COOKIE,
} from "@/lib/discord/oauth-constants";
import { oauthStateCookieOptions } from "@/lib/auth/oauth-state";

/** Persist a safe post-login path for the Discord OAuth round-trip. */
export function setOAuthNextCookie(res: NextResponse, raw: unknown): void {
  const next = safeAuthNext(raw, "");
  if (!next || next === "/") {
    res.cookies.set(DISCORD_OAUTH_NEXT_COOKIE, "", {
      ...oauthStateCookieOptions(0),
      maxAge: 0,
    });
    return;
  }
  res.cookies.set(DISCORD_OAUTH_NEXT_COOKIE, next, oauthStateCookieOptions());
}

export function clearOAuthNextCookie(res: NextResponse): void {
  res.cookies.set(DISCORD_OAUTH_NEXT_COOKIE, "", {
    ...oauthStateCookieOptions(0),
    maxAge: 0,
  });
}

export function readOAuthNextCookie(
  cookieValue: string | undefined,
  fallback = "/",
): string {
  return safeAuthNext(cookieValue, fallback);
}
