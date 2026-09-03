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
    <div className="rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
      <p className="mb-2 text-[13px] font-medium tracking-wide text-[var(--muted)]">
        Тихий каталог
      </p>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Скрывает онгоинги и смещает акцент на завершённые тайтлы.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void save(!on)}
        className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
          on
            ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-white"
            : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:bg-white/[.06]"
        }`}
      >
        {on ? "Включён" : "Выключен"}
      </button>
    </div>
  );
}
