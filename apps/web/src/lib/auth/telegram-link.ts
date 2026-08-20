import crypto from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { telegramLinkCodes, users } from "@/lib/db/schema";
import { telegramConfigured } from "@/lib/auth/telegram";

const LINK_TTL_MS = 15 * 60 * 1000;

export function telegramBotUsername() {
  return process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "") || "";
}

export function createTelegramLinkCode(userId: string): { deepLink: string; code: string } | null {
  if (!telegramConfigured()) return null;
  const bot = telegramBotUsername();
  if (!bot) return null;

  const db = getDb();
  const now = new Date();
  db.delete(telegramLinkCodes)
    .where(
      and(eq(telegramLinkCodes.userId, userId), lt(telegramLinkCodes.expiresAt, now)),
    )
    .run();
  db.delete(telegramLinkCodes).where(eq(telegramLinkCodes.userId, userId)).run();

  const code = crypto.randomBytes(16).toString("hex");
  db.insert(telegramLinkCodes)
    .values({
      id: crypto.randomUUID(),
      userId,
      code,
      expiresAt: new Date(now.getTime() + LINK_TTL_MS),
      createdAt: now,
    })
    .run();

  return {
    code,
    deepLink: `https://t.me/${bot}?start=link_${code}`,
  };
}

export type TelegramLinkResult =
  | { ok: true; username: string | null }
  | { ok: false; error: string };

/** Consume a deep-link payload from /start link_<code> and bind the Telegram chat. */
export function consumeTelegramLinkCode(input: {
  code: string;
  telegramId: string;
  telegramUsername: string | null;
}): TelegramLinkResult {
  const db = getDb();
  const now = new Date();
  const row = db
    .select()
    .from(telegramLinkCodes)
    .where(
      and(eq(telegramLinkCodes.code, input.code), gt(telegramLinkCodes.expiresAt, now)),
    )
    .get();

  if (!row) {
    return { ok: false, error: "Ссылка устарела или уже использована. Создай новую в настройках ChetMedia." };
  }

  const taken = db.select().from(users).where(eq(users.telegramId, input.telegramId)).get();
  if (taken && taken.id !== row.userId) {
    return {
      ok: false,
      error: "Этот Telegram уже привязан к другому аккаунту ChetMedia.",
    };
  }

  db.update(users)
    .set({
      telegramId: input.telegramId,
      telegramUsername: input.telegramUsername,
      updatedAt: now,
    })
    .where(eq(users.id, row.userId))
    .run();
  db.delete(telegramLinkCodes).where(eq(telegramLinkCodes.id, row.id)).run();

  return { ok: true, username: input.telegramUsername };
}
