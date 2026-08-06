"use client";

import { useState, useTransition } from "react";

export function AdminCachePanel() {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function run(action: "refresh_catalog" | "warm_ongoing") {
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/cache", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          catalogTotal?: number;
          ongoingCount?: number;
        };
        if (!res.ok) {
          setError(data.error || "Ошибка");
          return;
        }
        setMsg(
          data.message ||
            (action === "refresh_catalog"
              ? `Каталог обновлён · ${data.catalogTotal ?? "?"} тайтлов`
              : `Онгоинги прогреты · ${data.ongoingCount ?? "?"} шт`),
        );
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <section className="mt-8 rounded-2xl border border-white/[.08] bg-[#0e0e0e] p-5">
      <h2 className="font-logo text-xl font-bold">Кэш / прогрев</h2>
      <p className="mt-1 text-sm text-white/45">
        Сброс unified-каталога на мосте и прогрев онгоингов (фоновый мост).
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary text-sm"
          disabled={pending}
          onClick={() => run("refresh_catalog")}
        >
          Сбросить каталог
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={pending}
          onClick={() => run("warm_ongoing")}
        >
          Прогреть онгоинги
        </button>
      </div>
      {msg ? <p className="mt-3 text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
    </section>
  );
}
