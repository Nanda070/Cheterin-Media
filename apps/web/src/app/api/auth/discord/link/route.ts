import { NextResponse } from "next/server";
import {
  mintOAuthState,
  redirectWithOAuthState,
  resolveOAuthFlow,
} from "@/lib/auth/oauth-state";
import { getActorUser, getCurrentUser } from "@/lib/auth/session";
import { buildDiscordAuthorizeUrl, discordOAuthConfigured } from "@/lib/discord/oauth";
import { DISCORD_OAUTH_STATE_COOKIE } from "@/lib/discord/oauth-constants";
import { absoluteUrl } from "@/lib/site-url";

/**
 * Discord **account-link** start. Requires a real session and refuses
 * read-only impersonation; the state is bound to that actor + session.
 */
export async function GET() {
  const actor = await getActorUser();
  const effective = await getCurrentUser();
  const flow = resolveOAuthFlow({
    actor: actor ? { id: actor.id, sessionId: actor.sessionId } : null,
    impersonating: effective?.impersonating,
    requireActor: true,
  });

  if (flow.kind === "blocked") {
    return NextResponse.redirect(
      absoluteUrl(
        flow.reason === "impersonating"
          ? "/settings?error=discord_impersonation"
          : "/login?next=/settings",
      ),
    );
  }
  if (flow.kind !== "link") {
    return NextResponse.redirect(absoluteUrl("/login?next=/settings"));
  }

  if (!discordOAuthConfigured()) {
    return NextResponse.redirect(absoluteUrl("/settings?error=discord_not_configured"));
  }

  const state = mintOAuthState({ mode: "link", binding: flow.binding });
  return redirectWithOAuthState(
    buildDiscordAuthorizeUrl(state),
    DISCORD_OAUTH_STATE_COOKIE,
    state,
  );
}
