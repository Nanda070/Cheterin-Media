import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  clearOAuthStateCookie,
  verifyOAuthState,
} from "@/lib/auth/oauth-state";
import { getCurrentUser } from "@/lib/auth/session";
import { absoluteUrl } from "@/lib/site-url";
import {
  exchangeShikimoriCode,
  fetchShikimoriMe,
  saveShikimoriOAuthForUser,
  shikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "@/lib/shikimori/oauth-constants";

function redirectClearingState(path: string) {
  const res = NextResponse.redirect(absoluteUrl(path));
  clearOAuthStateCookie(res, SHIKIMORI_OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return redirectClearingState("/login?next=/settings");

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const expected = cookieStore.get(SHIKIMORI_OAUTH_STATE_COOKIE)?.value;

  if (!code || !verifyOAuthState(expected, state)) {
    return redirectClearingState("/settings?error=shiki_state");
  }
  if (!shikimoriOAuthConfigured()) {
    return redirectClearingState("/settings?error=shiki_oauth");
  }

  try {
    const tokens = await exchangeShikimoriCode(code);
    const me = await fetchShikimoriMe(tokens.access_token);
    saveShikimoriOAuthForUser(user.id, me.id, me.nickname, tokens);
    return redirectClearingState("/settings?shiki=linked");
  } catch {
    return redirectClearingState("/settings?error=shiki_token");
  }
}
