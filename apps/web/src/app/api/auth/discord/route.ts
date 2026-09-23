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
 * Discord **login** start. A signed-in visitor is handed off to the account-link
 * entrypoint instead, so the two flows never share one state.
 */
export async function GET() {
  const actor = await getActorUser();
  const effective = await getCurrentUser();
  const flow = resolveOAuthFlow({
    actor: actor ? { id: actor.id, sessionId: actor.sessionId } : null,
    impersonating: effective?.impersonating,
  });

  if (flow.kind === "blocked") {
    return NextResponse.redirect(absoluteUrl("/settings?error=discord_impersonation"));
  }
  if (flow.kind === "link") {
    return NextResponse.redirect(absoluteUrl("/api/auth/discord/link"));
  }

  if (!discordOAuthConfigured()) {
    return NextResponse.json(
      {
        error: "discord_not_configured",
        hint: "Заполни DISCORD_CLIENT_ID и DISCORD_CLIENT_SECRET в .env.local",
      },
      { status: 501 },
    );
  }

  const state = mintOAuthState({ mode: "login" });
  return redirectWithOAuthState(
    buildDiscordAuthorizeUrl(state),
    DISCORD_OAUTH_STATE_COOKIE,
    state,
  );
}
