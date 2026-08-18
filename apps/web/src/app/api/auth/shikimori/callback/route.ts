import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { absoluteUrl } from "@/lib/site-url";
import {
  exchangeShikimoriCode,
  fetchShikimoriMe,
  saveShikimoriOAuthForUser,
  shikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "@/lib/shikimori/oauth-constants";

function redirectTo(path: string) {
  return NextResponse.redirect(absoluteUrl(path));
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return redirectTo("/login?next=/settings");

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const expected = cookieStore.get(SHIKIMORI_OAUTH_STATE_COOKIE)?.value;
  cookieStore.delete(SHIKIMORI_OAUTH_STATE_COOKIE);

  if (!code || !state || !expected || state !== expected) {
    return redirectTo("/settings?error=shiki_state");
  }
  if (!shikimoriOAuthConfigured()) {
    return redirectTo("/settings?error=shiki_oauth");
  }

  try {
    const tokens = await exchangeShikimoriCode(code);
    const me = await fetchShikimoriMe(tokens.access_token);
    saveShikimoriOAuthForUser(user.id, me.id, me.nickname, tokens);
    return redirectTo("/settings?shiki=linked");
  } catch {
    return redirectTo("/settings?error=shiki_token");
  }
}
