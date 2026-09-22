import { NextResponse } from "next/server";
import { mintOAuthState, redirectWithOAuthState } from "@/lib/auth/oauth-state";
import { getCurrentUser } from "@/lib/auth/session";
import { absoluteUrl } from "@/lib/site-url";
import {
  buildShikimoriAuthorizeUrl,
  shikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "@/lib/shikimori/oauth-constants";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(absoluteUrl("/login?next=/settings"));
  }
  if (!shikimoriOAuthConfigured()) {
    return NextResponse.redirect(absoluteUrl("/settings?error=shiki_oauth"));
  }

  const state = mintOAuthState();
  const url = buildShikimoriAuthorizeUrl(state);
  return redirectWithOAuthState(url, SHIKIMORI_OAUTH_STATE_COOKIE, state);
}
