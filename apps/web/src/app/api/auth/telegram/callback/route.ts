import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { createSession, getCurrentUser } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { verifyTelegramLogin } from "@/lib/auth/telegram";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { absoluteUrl } from "@/lib/site-url";

function redirectTo(path: string) {
  return NextResponse.redirect(absoluteUrl(path));
}

function usernameBase(value: string, id: string) {
  const normalized = value.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 20);
  return normalized || `telegram_${id.slice(0, 12)}`;
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const data = verifyTelegramLogin(Object.fromEntries(params.entries()));
  if (!data) return redirectTo("/login?error=telegram");

  const db = getDb();
  const current = await getCurrentUser();
  const linked = db.select().from(users).where(eq(users.telegramId, data.id)).get();
  const telegramUsername = data.username || null;

  if (current) {
    if (linked && linked.id !== current.id) {
      return redirectTo("/settings?tab=links&error=telegram_already_linked");
    }
    db.update(users)
      .set({ telegramId: data.id, telegramUsername, updatedAt: new Date() })
      .where(eq(users.id, current.id))
      .run();
    return redirectTo("/settings?tab=links");
  }

  if (linked) {
    if (linked.banned) return redirectTo("/login?error=banned");
    await createSession(linked.id);
    return redirectTo("/");
  }

  const email = `${data.id}@telegram.chetmedia.local`;
  let username = usernameBase(data.username || data.first_name || "", data.id);
  let suffix = 0;
  while (db.select().from(users).where(eq(users.username, username)).get()) {
    suffix += 1;
    username = `${usernameBase(data.username || data.first_name || "telegram", data.id).slice(0, 18)}${suffix}`;
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const displayName = [data.first_name, data.last_name].filter(Boolean).join(" ") || data.username || username;
  db.insert(users)
    .values({
      id,
      email,
      username,
      passwordHash: await hashPassword(crypto.randomUUID() + crypto.randomUUID()),
      displayName,
      avatarUrl: data.photo_url || null,
      telegramId: data.id,
      telegramUsername,
      role: "user",
      totpEnabled: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  await createSession(id);
  return redirectTo("/");
}
