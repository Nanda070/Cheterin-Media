import { NextResponse } from "next/server";

export async function GET() {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const redirectUri =
    process.env.DISCORD_REDIRECT_URI || "http://127.0.0.1:3000/api/auth/discord/callback";

  if (!clientId) {
    return NextResponse.json(
      {
        error: "discord_not_configured",
        hint: "Заполни DISCORD_CLIENT_ID и DISCORD_CLIENT_SECRET в .env.local",
      },
      { status: 501 },
    );
  }

  const url = new URL("https://discord.com/api/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify email");
  return NextResponse.redirect(url.toString());
}
