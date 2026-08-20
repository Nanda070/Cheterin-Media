import { NextResponse } from "next/server";
import { absoluteUrl } from "@/lib/site-url";
import { telegramConfigured } from "@/lib/auth/telegram";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] || char);
}

/**
 * Telegram's Login Widget must be rendered by Telegram's script. This tiny
 * interstitial keeps its signed callback server-side and works for login/link.
 */
export async function GET() {
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  if (!telegramConfigured() || !username) {
    return NextResponse.json(
      {
        error: "telegram_not_configured",
        hint: "Заполни TELEGRAM_BOT_TOKEN и TELEGRAM_BOT_USERNAME в .env.local",
      },
      { status: 501 },
    );
  }

  const callback = absoluteUrl("/api/auth/telegram/callback");
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Вход через Telegram</title></head>
<body style="background:#111;color:#fff;font-family:system-ui;display:grid;place-items:center;min-height:90vh">
<main style="text-align:center"><p>Продолжить через Telegram</p>
<script async src="https://telegram.org/js/telegram-widget.js?22" data-telegram-login="${escapeHtml(username)}" data-size="large" data-radius="10" data-auth-url="${escapeHtml(callback)}" data-request-access="write"></script>
<noscript>Для входа через Telegram включите JavaScript.</noscript></main></body></html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
