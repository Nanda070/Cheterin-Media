"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction, type AuthState } from "@/lib/auth/actions";
import { defaultTvAuthNext, safeAuthNext } from "@/lib/auth/safe-next";
import { tvHomeHref } from "@/lib/tv/links";
import "./tv-ime.css";

export function TvLoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    loginAction,
    {},
  );

  const needs2fa = Boolean(state.needs2fa && state.pendingChallengeId);
  const returnTo = safeAuthNext(next, defaultTvAuthNext());
  const discordHref = `/api/auth/discord?next=${encodeURIComponent(returnTo)}`;

  return (
    <form action={formAction} className="tv-ime-panel space-y-6">
      <input type="hidden" name="next" value={returnTo} />
      <div>
        <h1 className="font-logo text-4xl font-black tracking-tight">
          {needs2fa ? "Двухфакторная проверка" : "Вход"}
        </h1>
        <p className="tv-ime-hint mt-3">
          {needs2fa
            ? state.message ||
              (state.twoFactorMethod === "telegram"
                ? "Введи код из Telegram."
                : "Введи код из приложения-аутентификатора.")
            : "Email или юзернейм и пароль, либо Discord. Passkey на TV пока недоступен."}
        </p>
      </div>

      {state.error ? (
        <p className="tv-ime-error" role="alert">
          {state.error}
        </p>
      ) : null}

      {needs2fa ? (
        <>
          <input
            type="hidden"
            name="pendingChallengeId"
            value={state.pendingChallengeId ?? ""}
          />
          {state.twoFactorMethod ? (
            <input
              type="hidden"
              name="twoFactorMethod"
              value={state.twoFactorMethod}
            />
          ) : null}
          <label className="block">
            <span className="tv-ime-label">
              {state.twoFactorMethod === "telegram"
                ? "Код из Telegram"
                : "Код 2FA"}
            </span>
            <input
              className="tv-ime-input"
              name="totpCode"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              required
              autoFocus
              data-tv-focus
            />
          </label>
        </>
      ) : (
        <>
          <label className="block">
            <span className="tv-ime-label">Email или юзернейм</span>
            <input
              className="tv-ime-input"
              name="login"
              autoComplete="username"
              required
              data-tv-focus
            />
          </label>
          <label className="block">
            <span className="tv-ime-label">Пароль</span>
            <input
              className="tv-ime-input"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              data-tv-focus
            />
          </label>
        </>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          className="tv-ime-submit"
          disabled={pending}
          data-tv-focus
        >
          {pending ? "Подождите…" : needs2fa ? "Подтвердить" : "Войти"}
        </button>
        {!needs2fa ? (
          <a
            href={discordHref}
            className="tv-nav-btn btn btn-ghost px-6 py-4 text-lg"
            data-tv-focus
          >
            Войти через Discord
          </a>
        ) : null}
        <Link
          href={tvHomeHref()}
          className="tv-nav-btn btn btn-ghost px-6 py-4 text-lg"
          data-tv-focus
        >
          ← На главную TV
        </Link>
      </div>
    </form>
  );
}
