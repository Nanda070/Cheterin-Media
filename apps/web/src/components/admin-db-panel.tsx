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
        const res = await fetch("/api/admin/db/backup", {
          credentials: "include",
          cache: "no-store",
        });
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (!res.ok || ct.includes("application/json")) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(
            data.error === "forbidden"
              ? "Нужны права админа"
              : data.error || `Ошибка ${res.status}`,
          );
          return;
        }
        const blob = await res.blob();
        if (blob.size < 1024) {
          setError("Файл бэкапа слишком маленький — попробуйте прямую ссылку ниже");
          return;
        }
        const cd = res.headers.get("Content-Disposition") || "";
        const match = cd.match(/filename="([^"]+)"/);
        const name = match?.[1] || "chetmedia-backup.db";
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(href);
        setMsg(`Бэкап скачан (${Math.round(blob.size / 1024 / 1024)} МБ)`);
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
          credentials: "include",
        });
        const data = (await res.json()) as { error?: string; message?: string };
        if (!res.ok) {
          const err = data.error || "restore_failed";
          setError(
            err === "maintenance_required"
              ? "Сначала включите режим техработ (maintenance)"
              : err === "integrity_failed"
                ? "Файл БД не прошёл integrity_check"
                : err === "schema_probe_failed"
                  ? "В файле нет нужных таблиц схемы"
                  : err === "confirmation_required"
                    ? "Нужно подтверждение восстановления"
                    : err === "file_too_large"
                      ? "Файл слишком большой (превышен лимит восстановления)"
                      : data.error || "Восстановление не удалось",
          );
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
    <section className="admin-danger-zone mt-8">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--danger)]">Зона риска</p>
      <h2 className="mt-1 font-logo text-xl font-bold">Резервная копия и восстановление БД</h2>
      <p className="mt-1 text-sm text-white/45">
        Только для админов. Сначала включите maintenance (mega-ops). Восстановление проверяет
        integrity/schema, затем заменяет chetmedia.db — нужен restart chetmedia-web.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary !rounded-xl text-sm"
          disabled={pending}
          onClick={() => downloadBackup()}
        >
          Скачать бэкап
        </button>
        <a href="/api/admin/db/backup" className="btn btn-ghost !rounded-xl text-sm" download>
          Прямая ссылка
        </a>
      </div>
      <div className="mt-5 space-y-3 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger)]/[.04] p-4">
        <p className="text-sm font-semibold">Восстановить из файла</p>
        <input ref={fileRef} type="file" accept=".db,application/x-sqlite3" className="admin-file" />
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
          className="btn btn-ghost !rounded-xl text-sm text-[var(--danger)]"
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
