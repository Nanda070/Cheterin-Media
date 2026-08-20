"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { AuthState } from "@/lib/auth/actions";
import { passwordRequirementStatus } from "@/lib/auth/password-rules";

type Mode = "login" | "register";

export function AuthForm({
  mode,
  action,
}: {
  mode: Mode;
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [confirmFocused, setConfirmFocused] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const needs2fa = Boolean(state.needs2fa && state.pendingUserId);
  const showPasswordHints =
    mode === "register" && !needs2fa && (passwordFocused || password.length > 0);
  const passwordChecks = passwordRequirementStatus(password);
  const showMismatch =
    mode === "register" &&
    !needs2fa &&
    (confirmFocused || passwordConfirm.length > 0) &&
    passwordConfirm.length > 0 &&
    password !== passwordConfirm;

  useEffect(() => {
    return () => {
      if (cooldownRef.current) clearInterval(cooldownRef.current);
    };
  }, []);

  function startCooldown(seconds: number) {
    if (cooldownRef.current) clearInterval(cooldownRef.current);
    setCooldown(seconds);
    cooldownRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          if (cooldownRef.current) clearInterval(cooldownRef.current);
          cooldownRef.current = null;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function sendOtp() {
    setOtpError(null);
    setOtpMessage(null);

    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      setOtpError("Укажи корректный email");
      return;
    }

    setOtpSending(true);
    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        cooldownSec?: number;
      };

      if (!res.ok) {
        setOtpError(data.error || "Не удалось отправить код");
        if (data.cooldownSec) startCooldown(data.cooldownSec);
        return;
      }

      setOtpMessage(data.message || "Код отправлен на почту");
      startCooldown(data.cooldownSec ?? 60);
    } catch {
      setOtpError("Сеть недоступна. Попробуй ещё раз.");
    } finally {
      setOtpSending(false);
    }
  }

  return (
    <form action={formAction} className="card-panel mx-auto w-full max-w-md space-y-4 p-6 sm:p-8">
      <div>
        <h1 className="font-logo text-3xl font-black tracking-tight">
          {needs2fa
            ? "Двухфакторная проверка"
            : mode === "login"
              ? "Вход"
              : "Регистрация"}
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {needs2fa
            ? state.message || "Введи код из приложения-аутентификатора или резервный код."
            : mode === "login"
              ? "Email или юзернейм + пароль. Можно продолжать как гость."
              : "Подтверди email кодом из письма, затем создай аккаунт."}
        </p>
      </div>

      {needs2fa ? (
        <>
          {state.pendingUserId ? (
            <input type="hidden" name="pendingUserId" value={state.pendingUserId} />
          ) : null}
          {state.pendingChallengeId ? (
            <input type="hidden" name="pendingChallengeId" value={state.pendingChallengeId} />
          ) : null}
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">
              {state.twoFactorMethod === "telegram" ? "Код из Telegram" : "Код 2FA"}
            </span>
            <input
              className="input"
              name="totpCode"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              required
              autoFocus
            />
          </label>
        </>
      ) : mode === "login" ? (
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--muted)]">Email или юзернейм</span>
          <input className="input" name="login" autoComplete="username" required />
        </label>
      ) : (
        <>
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">Email</span>
            <input
              className="input"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setOtpError(null);
                setOtpMessage(null);
              }}
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">Юзернейм</span>
            <input className="input" name="username" autoComplete="username" required />
          </label>
        </>
      )}

      {!needs2fa ? (
        <div className="space-y-1.5">
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">Пароль</span>
            <input
              className="input"
              type="password"
              name="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={mode === "register" ? () => setPasswordFocused(true) : undefined}
              onBlur={mode === "register" ? () => setPasswordFocused(false) : undefined}
            />
          </label>
          {showPasswordHints ? (
            <ul className="space-y-1 px-0.5 pt-0.5" aria-live="polite">
              {passwordChecks.map((check) => (
                <li
                  key={check.id}
                  className={`flex items-center gap-2 text-xs transition-colors ${
                    check.met ? "text-[var(--accent)]" : "text-[var(--muted)]"
                  }`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border text-[9px] leading-none ${
                      check.met
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--card-border)] text-transparent"
                    }`}
                    aria-hidden
                  >
                    ✓
                  </span>
                  {check.label}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {mode === "register" && !needs2fa && (
        <>
          <div className="space-y-1.5">
            <label className="block space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Повтор пароля</span>
              <input
                className="input"
                type="password"
                name="passwordConfirm"
                autoComplete="new-password"
                required
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                onFocus={() => setConfirmFocused(true)}
                onBlur={() => setConfirmFocused(false)}
              />
            </label>
            {showMismatch ? (
              <p className="px-0.5 text-xs text-[var(--danger)]" aria-live="polite">
                Пароли не совпадают
              </p>
            ) : passwordConfirm.length > 0 && password === passwordConfirm ? (
              <p className="flex items-center gap-2 px-0.5 text-xs text-[var(--accent)]" aria-live="polite">
                <span
                  className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] text-[9px] leading-none text-[var(--accent)]"
                  aria-hidden
                >
                  ✓
                </span>
                Пароли совпадают
              </p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-2xl border border-[var(--card-border)] bg-[var(--background)]/50 p-3.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="block min-w-0 flex-1 space-y-1.5 text-sm">
                <span className="text-[var(--muted)]">Код из письма</span>
                <input
                  className="input tracking-[0.28em]"
                  name="otpCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  pattern="\d{6}"
                  required
                />
              </label>
              <button
                type="button"
                className="btn btn-ghost w-full shrink-0 !rounded-xl !px-3.5 !py-3 text-sm sm:w-auto"
                disabled={otpSending || cooldown > 0}
                onClick={sendOtp}
              >
                {otpSending
                  ? "Отправка…"
                  : cooldown > 0
                    ? `${cooldown}с`
                    : "Отправить код"}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Нажми «Отправить код», затем введи 6 цифр из письма на {email || "твой email"}. Код
              действует 10 минут.
            </p>
            {otpMessage ? (
              <p className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--accent)]">
                {otpMessage}
              </p>
            ) : null}
            {otpError ? (
              <p className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
                {otpError}
              </p>
            ) : null}
          </div>
        </>
      )}

      {state.error ? (
        <p className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}

      <button type="submit" className="btn btn-primary w-full !rounded-xl" disabled={pending}>
        {pending
          ? "Секунду…"
          : needs2fa
            ? "Подтвердить"
            : mode === "login"
              ? "Войти"
              : "Создать аккаунт"}
      </button>

      {!needs2fa ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <a href="/api/auth/discord" className="btn btn-ghost w-full !rounded-xl">
            Войти через Discord
          </a>
          <a href="/api/auth/telegram" className="btn btn-ghost w-full !rounded-xl">
            Войти через Telegram
          </a>
        </div>
      ) : null}

      <p className="text-center text-sm text-[var(--muted)]">
        {mode === "login" ? (
          <>
            Нет аккаунта?{" "}
            <Link href="/register" className="text-[var(--accent)] hover:underline">
              Регистрация
            </Link>
            {" · "}
            <Link href="/forgot-password" className="text-[var(--accent)] hover:underline">
              Забыл пароль
            </Link>
          </>
        ) : (
          <>
            Уже есть аккаунт?{" "}
            <Link href="/login" className="text-[var(--accent)] hover:underline">
              Войти
            </Link>
          </>
        )}
        {" · "}
        <Link href="/" className="text-[var(--accent)] hover:underline">
          Как гость
        </Link>
      </p>
    </form>
  );
}
