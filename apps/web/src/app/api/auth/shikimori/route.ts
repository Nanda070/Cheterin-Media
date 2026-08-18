import { NextResponse } from "next/server";
import { cookies } from "next/headers";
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

  const state = crypto.randomUUID();
  const cookieStore = await cookies();
  cookieStore.set(SHIKIMORI_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const url = buildShikimoriAuthorizeUrl(state);
  return NextResponse.redirect(url);
}
