"use client";

import { useState } from "react";

export function QuietCatalogToggle({
  initial,
  onFeedback,
}: {
  initial: boolean;
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function save(next: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/settings/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quietCatalog: next }),
      });
      if (!res.ok) {
        onFeedback?.("Не удалось сохранить тихий каталог", true);
        return;
      }
      setOn(next);
      onFeedback?.(next ? "Тихий каталог включён" : "Тихий каталог выключен");
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-white/[.06] bg-white/[.02] p-6 sm:p-7">
      <div className="space-y-2">
        <p className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
          Тихий каталог
        </p>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Скрывает онгоинги и смещает акцент на завершённые тайтлы.
        </p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void save(!on)}
        className={`min-h-14 w-fit rounded-xl border px-5 py-4 text-sm font-semibold transition ${
          on
            ? "border-[var(--accent)] bg-[var(--accent)]/18 text-white shadow-[inset_0_0_0_1px_rgba(225,29,72,0.35)]"
            : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:border-white/[.14] hover:bg-white/[.06]"
        }`}
      >
        {on ? "Включён" : "Выключен"}
      </button>
    </div>
  );
}
