import { NextResponse } from "next/server";
import { consumeTelegramLinkCode } from "@/lib/auth/telegram-link";

type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string };
    from?: { id?: number | string; username?: string; first_name?: string };
    text?: string;
  };
};

function botToken() {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
}

function webhookSecret() {
  return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || "";
}

async function reply(chatId: string, text: string) {
  const token = botToken();
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  }).catch(() => null);
}

export async function POST(req: Request) {
  const expected = webhookSecret();
  if (expected) {
    const got = req.headers.get("x-telegram-bot-api-secret-token") || "";
    if (got !== expected) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const message = update.message;
  const chatId = message?.chat?.id != null ? String(message.chat.id) : "";
  const text = (message?.text || "").trim();
  if (!chatId || !text) {
    return NextResponse.json({ ok: true });
  }

  const startMatch = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
  if (!startMatch) {
    return NextResponse.json({ ok: true });
  }

  const payload = (startMatch[1] || "").trim();
  const linkMatch = payload.match(/^link_([a-f0-9]{32})$/i);
  if (!linkMatch) {
    await reply(
      chatId,
      "Привет! Чтобы привязать Telegram к ChetMedia, открой Настройки → Привязки на сайте и нажми «Привязать Telegram».",
    );
    return NextResponse.json({ ok: true });
  }

  const telegramId = message?.from?.id != null ? String(message.from.id) : chatId;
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
