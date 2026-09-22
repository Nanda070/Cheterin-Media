import { NextResponse } from "next/server";
import { cookies } from "next/headers";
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

  const state = crypto.randomUUID();
  const cookieStore = await cookies();
  cookieStore.set(DISCORD_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const url = new URL("https://discord.com/api/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify email");
  url.searchParams.set("state", state);
  return NextResponse.redirect(url.toString());
}
