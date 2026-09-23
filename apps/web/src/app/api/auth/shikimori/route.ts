import { NextResponse } from "next/server";
import {
  mintOAuthState,
  redirectWithOAuthState,
  resolveOAuthFlow,
} from "@/lib/auth/oauth-state";
import { getActorUser, getCurrentUser } from "@/lib/auth/session";
import { absoluteUrl } from "@/lib/site-url";
import {
  buildShikimoriAuthorizeUrl,
  shikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "@/lib/shikimori/oauth-constants";

/**
 * Shikimori is **account-link only** (no provider sign-in): requires a real
 * session, refuses read-only impersonation, binds the state to actor + session.
 */
export async function GET() {
  const actor = await getActorUser();
  const effective = await getCurrentUser();
  const flow = resolveOAuthFlow({
    actor: actor ? { id: actor.id, sessionId: actor.sessionId } : null,
    impersonating: effective?.impersonating,
    requireActor: true,
  });

  if (flow.kind !== "link") {
    return NextResponse.redirect(
      absoluteUrl(
        flow.kind === "blocked" && flow.reason === "impersonating"
          ? "/settings?error=shiki_impersonation"
          : "/login?next=/settings",
      ),
    );
  }

  if (!shikimoriOAuthConfigured()) {
    return NextResponse.redirect(absoluteUrl("/settings?error=shiki_oauth"));
  }

  const state = mintOAuthState({ mode: "link", binding: flow.binding });
  const url = buildShikimoriAuthorizeUrl(state);
  return redirectWithOAuthState(url, SHIKIMORI_OAUTH_STATE_COOKIE, state);
}
