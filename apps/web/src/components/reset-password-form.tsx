"use client";

import { useActionState } from "react";
import Link from "next/link";
import { resetPasswordAction, type AuthState } from "@/lib/auth/actions";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, {} as AuthState);

  if (!token) {
    return (
      <div className="card-panel mx-auto max-w-md p-6 text-sm text-[var(--muted)]">
        Нет токена. Запроси новую ссылку на{" "}
        <Link href="/forgot-password" className="text-[var(--accent)] hover:underline">
          /forgot-password
        </Link>
        .
      </div>
    );
  }

  return (
    <form action={formAction} className="card-panel mx-auto w-full max-w-md space-y-4 p-6 sm:p-8">
      <div>
        <h1 className="font-logo text-3xl font-black">Новый пароль</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Минимум 8 символов, буквы и цифры.</p>
      </div>
      <input type="hidden" name="token" value={token} />
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--muted)]">Пароль</span>
        <input className="input" type="password" name="password" required />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--muted)]">Повтор</span>
        <input className="input" type="password" name="passwordConfirm" required />
      </label>
      {state.error ? (
        <p className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary w-full !rounded-xl" disabled={pending}>
        {pending ? "…" : "Сохранить"}
      </button>
    </form>
  );
}
