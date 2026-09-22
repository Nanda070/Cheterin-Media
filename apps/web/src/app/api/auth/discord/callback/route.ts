import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, getCurrentUser } from "@/lib/auth/session";
import {
  clearOAuthStateCookie,
  verifyOAuthState,
} from "@/lib/auth/oauth-state";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { DISCORD_OAUTH_STATE_COOKIE } from "@/lib/discord/oauth-constants";
import { absoluteUrl, getDiscordRedirectUri } from "@/lib/site-url";

function redirectClearingState(path: string) {
  const res = NextResponse.redirect(absoluteUrl(path));
  clearOAuthStateCookie(res, DISCORD_OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const redirectUri = getDiscordRedirectUri();

  const cookieStore = await cookies();
  const expected = cookieStore.get(DISCORD_OAUTH_STATE_COOKIE)?.value;

  if (!code || !verifyOAuthState(expected, state)) {
    return redirectClearingState("/login?error=discord_state");
  }

  if (!clientId || !clientSecret) {
    return redirectClearingState("/login?error=discord");
  }

  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    return redirectClearingState("/login?error=discord_token");
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  const meRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!meRes.ok) {
    return redirectClearingState("/login?error=discord_user");
  }

  const me = (await meRes.json()) as {
    id: string;
    username: string;
    email?: string;
    global_name?: string;
  };

  const db = getDb();
  const current = await getCurrentUser();
  if (current) {
    db.update(users)
      .set({ discordId: me.id, updatedAt: new Date() })
      .where(eq(users.id, current.id))
      .run();
    return redirectClearingState("/settings");
  }

  const byDiscord = db.select().from(users).where(eq(users.discordId, me.id)).get();
  if (byDiscord) {
    if (byDiscord.banned) {
      return redirectClearingState("/login?error=banned");
    }
    await createSession(byDiscord.id);
    return redirectClearingState("/");
  }

  const email = me.email || `${me.id}@discord.chetmedia.local`;
  const baseUsername = (me.username || `discord_${me.id}`).replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 20);
  let username = baseUsername || `user_${me.id.slice(0, 6)}`;
  let suffix = 0;
  while (db.select().from(users).where(eq(users.username, username)).get()) {
    suffix += 1;
    username = `${baseUsername.slice(0, 18)}${suffix}`;
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(crypto.randomUUID() + crypto.randomUUID());

  db.insert(users)
    .values({
      id,
      email,
      username,
      passwordHash,
      displayName: me.global_name || me.username,
      discordId: me.id,
      role: "user",
      totpEnabled: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  await createSession(id);
  return redirectClearingState("/");
}
