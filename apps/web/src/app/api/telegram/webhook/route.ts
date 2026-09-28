import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { consumeTelegramLinkCode } from "@/lib/auth/telegram-link";
import { telegramWebhookSecretMatches } from "@/lib/auth/telegram-webhook-secret";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists, users } from "@/lib/db/schema";
import { setNotifyPrefs } from "@/lib/notify/quiet-hours";

type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string };
    from?: { id?: number | string; username?: string; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number | string; username?: string };
    message?: { chat?: { id?: number | string }; message_id?: number };
  };
};

function botToken() {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
}

function webhookSecret() {
  return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || "";
}

async function tg(method: string, payload: Record<string, unknown>) {
  const token = botToken();
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => null);
}

async function reply(
  chatId: string,
  text: string,
  extra?: Record<string, unknown>,
) {
  await tg("sendMessage", { chat_id: chatId, text, ...extra });
}

function userByTelegram(telegramId: string) {
  return getDb().select().from(users).where(eq(users.telegramId, telegramId)).get();
}

async function handleCommand(chatId: string, telegramId: string, text: string) {
  const cmd = text.split(/\s+/)[0]?.replace(/@\w+$/, "").toLowerCase() || "";
  const user = userByTelegram(telegramId);

  if (cmd === "/start") return false;

  if (cmd === "/help") {
    await reply(
      chatId,
      [
        "ChetMedia бот:",
        "/watching — что смотрю",
        "/unlink — отвязать Telegram",
        "/mute — тишина уведомлений",
        "/digest — ежедневный дайджест вместо сразу",
        "/unmute — включить уведомления",
      ].join("\n"),
    );
    return true;
  }

  if (!user) {
    await reply(
      chatId,
      "Сначала привяжи Telegram в Настройках → Привязки на chetmedia.com.",
    );
    return true;
  }

  if (cmd === "/watching") {
    const rows = getDb()
      .select()
      .from(userLists)
      .where(eq(userLists.userId, user.id))
      .all()
      .filter((r) => r.status === "watching" || r.status === "rewatching")
      .slice(0, 12);
    const progress = getDb()
      .select()
      .from(episodeProgress)
      .where(eq(episodeProgress.userId, user.id))
      .all();
    if (!rows.length) {
      await reply(chatId, "Список «Смотрю» пуст.");
      return true;
    }
    const lines = rows.map((r) => {
      const p = progress.find((x) => x.shikimoriId === r.shikimoriId);
      const ep = p?.episode || r.episodesWatched || 1;
      return `• ${r.title} — серия ${ep}`;
    });
    await reply(chatId, `Сейчас смотришь:\n${lines.join("\n")}`);
    return true;
  }

  if (cmd === "/unlink") {
    getDb()
      .update(users)
      .set({
        telegramId: null,
        telegramUsername: null,
        telegram2faEnabled: false,
        telegramEpisodeNotifications: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .run();
    await reply(chatId, "Telegram отвязан от ChetMedia.");
    return true;
  }

  if (cmd === "/mute") {
    setNotifyPrefs(user.id, { notifyMuted: true });
    await reply(chatId, "Уведомления выключены. /unmute чтобы вернуть.");
    return true;
  }

  if (cmd === "/unmute") {
    setNotifyPrefs(user.id, { notifyMuted: false });
    await reply(chatId, "Уведомления снова включены.");
    return true;
  }

  if (cmd === "/digest") {
    const next = !user.notifyDigestEnabled;
    setNotifyPrefs(user.id, { notifyDigestEnabled: next });
    await reply(
      chatId,
      next
        ? "Включён ежедневный дайджест новых серий (вместо мгновенных)."
        : "Дайджест выключен — серии снова приходят сразу.",
    );
    return true;
  }

  return false;
}

export async function POST(req: Request) {
  const expected = webhookSecret();
  // Fail-closed in production: empty TELEGRAM_WEBHOOK_SECRET must not accept posts.
  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ ok: false }, { status: 503 });
    }
  } else {
    const got = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (!telegramWebhookSecretMatches(got, expected)) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const cb = update.callback_query;
  if (cb?.id) {
    await tg("answerCallbackQuery", { callback_query_id: cb.id });
    const data = (cb.data || "").trim();
    const chatId = cb.message?.chat?.id != null ? String(cb.message.chat.id) : "";
    const telegramId = cb.from?.id != null ? String(cb.from.id) : chatId;
    if (data === "mute" || data === "digest" || data === "watching") {
      await handleCommand(chatId || telegramId, telegramId, `/${data}`);
    }
    return NextResponse.json({ ok: true });
  }

  const message = update.message;
  const chatId = message?.chat?.id != null ? String(message.chat.id) : "";
  const text = (message?.text || "").trim();
  if (!chatId || !text) {
    return NextResponse.json({ ok: true });
  }

  const telegramId = message?.from?.id != null ? String(message.from.id) : chatId;

  const startMatch = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
  if (startMatch) {
    const payload = (startMatch[1] || "").trim();
    const linkMatch = payload.match(/^link_([a-f0-9]{32})$/i);
    if (!linkMatch) {
      await reply(
        chatId,
        "Привет! Чтобы привязать Telegram к ChetMedia, открой Настройки → Привязки на сайте и нажми «Привязать Telegram».\nКоманды: /help",
      );
      return NextResponse.json({ ok: true });
    }

    const result = consumeTelegramLinkCode({
      code: linkMatch[1].toLowerCase(),
      telegramId,
      telegramUsername: message?.from?.username?.slice(0, 64) || null,
    });

    if (!result.ok) {
      await reply(chatId, result.error);
      return NextResponse.json({ ok: true });
    }

    await reply(
      chatId,
      result.username
        ? `Готово! Telegram @${result.username} привязан к аккаунту ChetMedia. Можно включить уведомления и 2FA в настройках.`
        : "Готово! Telegram привязан к аккаунту ChetMedia. Можно включить уведомления и 2FA в настройках.",
    );
    return NextResponse.json({ ok: true });
  }

  await handleCommand(chatId, telegramId, text);
  return NextResponse.json({ ok: true });
}
