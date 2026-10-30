import { and, eq, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, getActorUser, getCurrentUser } from "@/lib/auth/session";
import {
  checkOAuthState,
  clearOAuthStateCookie,
  resolveOAuthFlow,
} from "@/lib/auth/oauth-state";
import {
  clearOAuthNextCookie,
  readOAuthNextCookie,
} from "@/lib/auth/oauth-next";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { DISCORD_OAUTH_NEXT_COOKIE, DISCORD_OAUTH_STATE_COOKIE } from "@/lib/discord/oauth-constants";
import { absoluteUrl, getDiscordRedirectUri } from "@/lib/site-url";
import { refreshValqauymMembership } from "@/lib/valqauym/membership";

function redirectClearingState(path: string) {
  const res = NextResponse.redirect(absoluteUrl(path));
  clearOAuthStateCookie(res, DISCORD_OAUTH_STATE_COOKIE);
  clearOAuthNextCookie(res);
  return res;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const redirectUri = getDiscordRedirectUri();

  // Link target is always the real cookie session, never an impersonated view.
  const actor = await getActorUser();
  const effective = await getCurrentUser();
  const flow = resolveOAuthFlow({
    actor: actor ? { id: actor.id, sessionId: actor.sessionId } : null,
    impersonating: effective?.impersonating,
  });
  if (flow.kind === "blocked") {
    return redirectClearingState("/settings?error=discord_impersonation");
  }

  const isLink = flow.kind === "link";
  const failBase = isLink ? "/settings" : "/login";

  const cookieStore = await cookies();
  const expected = cookieStore.get(DISCORD_OAUTH_STATE_COOKIE)?.value;
  const stateCheck = checkOAuthState({
    cookieValue: expected,
    queryState: state,
    expectMode: isLink ? "link" : "login",
    binding: isLink ? flow.binding : undefined,
  });

  if (!code || !stateCheck.ok) {
    return redirectClearingState(`${failBase}?error=discord_state`);
  }

  if (!clientId || !clientSecret) {
    return redirectClearingState(`${failBase}?error=discord`);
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
    return redirectClearingState(`${failBase}?error=discord_token`);
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  const meRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!meRes.ok) {
    return redirectClearingState(`${failBase}?error=discord_user`);
  }

  const me = (await meRes.json()) as {
    id: string;
    username: string;
    email?: string;
    global_name?: string;
  };

  const db = getDb();

  if (flow.kind === "link") {
    const takenByOther = db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.discordId, me.id), ne(users.id, flow.binding.actorId)))
      .get();
    if (takenByOther) {
      return redirectClearingState("/settings?error=discord_taken");
    }

    db.update(users)
      .set({ discordId: me.id, updatedAt: new Date() })
      .where(eq(users.id, flow.binding.actorId))
      .run();
    return redirectClearingState("/settings");
  }

  const loginNext = readOAuthNextCookie(
    cookieStore.get(DISCORD_OAUTH_NEXT_COOKIE)?.value,
    "/",
  );

  const byDiscord = db.select().from(users).where(eq(users.discordId, me.id)).get();
  if (byDiscord) {
    if (byDiscord.banned) {
      return redirectClearingState("/login?error=banned");
    }
    await createSession(byDiscord.id);
    await refreshValqauymMembership(byDiscord, { force: true });
    return redirectClearingState(loginNext);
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
  await refreshValqauymMembership(
    { id, discordId: me.id, valqauymCheckedAt: null },
    { force: true },
  );
  return redirectClearingState(loginNext);
}
