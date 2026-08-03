import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { createSession, getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const redirectUri =
    process.env.DISCORD_REDIRECT_URI || "http://127.0.0.1:3000/api/auth/discord/callback";

  if (!code || !clientId || !clientSecret) {
    return NextResponse.redirect(new URL("/login?error=discord", req.url));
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
    return NextResponse.redirect(new URL("/login?error=discord_token", req.url));
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  const meRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!meRes.ok) {
    return NextResponse.redirect(new URL("/login?error=discord_user", req.url));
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
    return NextResponse.redirect(new URL("/settings", req.url));
  }

  const byDiscord = db.select().from(users).where(eq(users.discordId, me.id)).get();
  if (byDiscord) {
    if (byDiscord.banned) {
      return NextResponse.redirect(new URL("/login?error=banned", req.url));
    }
    await createSession(byDiscord.id);
    return NextResponse.redirect(new URL("/", req.url));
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
  return NextResponse.redirect(new URL("/", req.url));
}
