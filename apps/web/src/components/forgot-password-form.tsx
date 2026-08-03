"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  forgotPasswordAction,
  type AuthState,
} from "@/lib/auth/actions";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, {} as AuthState);

  return (
    <form action={formAction} className="card-panel mx-auto w-full max-w-md space-y-4 p-6 sm:p-8">
      <div>
        <h1 className="font-logo text-3xl font-black">Сброс пароля</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Введи email аккаунта. Локально ссылка показывается на экране (без SMTP).
        </p>
      </div>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--muted)]">Email</span>
        <input className="input" type="email" name="email" required />
      </label>
      {state.error ? (
        <p className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-sm">
          <p>{state.message}</p>
          {state.resetUrl ? (
            <Link href={state.resetUrl} className="mt-2 inline-block font-semibold text-[var(--accent)] hover:underline">
              Открыть сброс пароля
            </Link>
          ) : null}
        </div>
      ) : null}
      <button type="submit" className="btn btn-primary w-full !rounded-xl" disabled={pending}>
        {pending ? "…" : "Сбросить"}
      </button>
      <p className="text-center text-sm text-[var(--muted)]">
        <Link href="/login" className="text-[var(--accent)] hover:underline">
          Назад ко входу
        </Link>
      </p>
    </form>
  );
}
