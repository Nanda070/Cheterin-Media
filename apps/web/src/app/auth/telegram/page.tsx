import type { Metadata } from "next";
import { TelegramLoginWidget } from "@/components/telegram-login-widget";
import { telegramConfigured } from "@/lib/auth/telegram";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Вход через Telegram" };

export default function TelegramLoginPage() {
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  const configured = telegramConfigured() && Boolean(botUsername);

  return (
    <div className="page-wrap flex justify-center py-14">
      <main className="card-panel w-full max-w-md space-y-5 p-6 sm:p-8">
        <div>
          <h1 className="font-logo text-3xl font-black tracking-tight">Вход через Telegram</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Подтверди вход через официальный виджет Telegram.
          </p>
        </div>

        {configured && botUsername ? (
          <TelegramLoginWidget
            botUsername={botUsername}
            callbackUrl={absoluteUrl("/api/auth/telegram/callback")}
          />
        ) : (
          <p className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
            Вход через Telegram временно не настроен. Попробуйте другой способ входа.
          </p>
        )}

        <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-sm leading-relaxed text-[var(--muted)]">
          <p className="font-medium text-[var(--foreground)]">Ошибка «Bot domain invalid»?</p>
          <p className="mt-1">
            Владелец бота должен открыть{" "}
            <a
              href="https://t.me/BotFather"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--accent)] hover:underline"
            >
              @BotFather
            </a>
            , выполнить <code>/setdomain</code>, выбрать <code>@ChetMedia_bot</code> и указать{" "}
            <code>chetmedia.com</code>. Сайт должен перенаправлять <code>www.chetmedia.com</code> на
            этот основной домен.
          </p>
        </div>
      </main>
    </div>
  );
}
