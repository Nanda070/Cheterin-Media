"use client";

import { useRef, useState, useTransition } from "react";

export function AdminDbPanel() {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function downloadBackup() {
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/db/backup");
        if (!res.ok) {
          setError("Не удалось скачать бэкап");
          return;
        }
        const blob = await res.blob();
        const cd = res.headers.get("Content-Disposition") || "";
        const match = cd.match(/filename="([^"]+)"/);
        const name = match?.[1] || "chetmedia-backup.db";
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = name;
        a.click();
        URL.revokeObjectURL(href);
        setMsg("Бэкап скачан");
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  function restore() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Выберите .db файл");
      return;
    }
    if (!confirm) {
      setError("Подтвердите восстановление");
      return;
    }
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("file", file);
        const res = await fetch("/api/admin/db/restore", {
          method: "POST",
          headers: { "x-restore-confirm": "yes-restore-db" },
          body: form,
        });
        const data = (await res.json()) as { error?: string; message?: string };
        if (!res.ok) {
          setError(data.error || "Восстановление не удалось");
          return;
        }
        setMsg(data.message || "Готово — перезапустите сервис");
        setConfirm(false);
        if (fileRef.current) fileRef.current.value = "";
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <section className="mt-8 rounded-2xl border border-white/[.08] bg-[#0e0e0e] p-5">
      <h2 className="font-logo text-xl font-bold">SQLite backup / restore</h2>
      <p className="mt-1 text-sm text-white/45">
        Только для админов. Восстановление заменяет chetmedia.db — нужен restart chetmedia-web.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary text-sm"
          disabled={pending}
          onClick={() => downloadBackup()}
        >
          Скачать бэкап
        </button>
      </div>
      <div className="mt-5 space-y-3 rounded-xl border border-white/[.06] bg-white/[.02] p-4">
        <p className="text-sm font-semibold">Восстановить из файла</p>
        <input ref={fileRef} type="file" accept=".db,application/x-sqlite3" className="text-sm" />
        <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
          />
          Я понимаю: текущая БД будет заменена
        </label>
        <button
          type="button"
          className="btn btn-ghost text-sm text-[var(--danger)]"
          disabled={pending || !confirm}
          onClick={() => restore()}
        >
          Восстановить
        </button>
      </div>
      {msg ? <p className="mt-3 text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
    </section>
  );
}
