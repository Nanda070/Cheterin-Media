import { NextResponse } from "next/server";
import { mintOAuthState, redirectWithOAuthState } from "@/lib/auth/oauth-state";
import { DISCORD_OAUTH_STATE_COOKIE } from "@/lib/discord/oauth-constants";
import { getDiscordRedirectUri } from "@/lib/site-url";

export async function GET() {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri = getDiscordRedirectUri();

  if (!clientId) {
    return NextResponse.json(
      {
        error: "discord_not_configured",
        hint: "Заполни DISCORD_CLIENT_ID и DISCORD_CLIENT_SECRET в .env.local",
      },
      { status: 501 },
    );
  }

  const state = mintOAuthState();
  const url = new URL("https://discord.com/api/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify email");
  url.searchParams.set("state", state);
  return redirectWithOAuthState(url.toString(), DISCORD_OAUTH_STATE_COOKIE, state);
}
