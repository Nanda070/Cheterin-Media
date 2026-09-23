import { getDiscordRedirectUri } from "@/lib/site-url";

/** Discord browser OAuth — shared by the login start, the link start and the callback. */

export function discordOAuthConfigured(): boolean {
  return Boolean(
    (process.env.DISCORD_CLIENT_ID || "").trim() &&
      (process.env.DISCORD_CLIENT_SECRET || "").trim(),
  );
}

export function getDiscordClientId(): string | null {
  const id = (process.env.DISCORD_CLIENT_ID || "").trim();
  return id || null;
}

export function buildDiscordAuthorizeUrl(state: string): string {
  const clientId = getDiscordClientId();
  if (!clientId) throw new Error("oauth_not_configured");
  const url = new URL("https://discord.com/api/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getDiscordRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify email");
  url.searchParams.set("state", state);
  return url.toString();
}
