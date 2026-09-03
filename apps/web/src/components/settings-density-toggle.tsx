"use client";

import { useState } from "react";

type Props = {
  initial: "compact" | "comfort" | string;
  onFeedback?: (message: string, error?: boolean) => void;
};

export function SettingsDensityToggle({ initial, onFeedback }: Props) {
  const [value, setValue] = useState(initial === "compact" ? "compact" : "comfort");
  const [busy, setBusy] = useState(false);

  async function save(next: "compact" | "comfort") {
    if (next === value || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/settings/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uiDensity: next }),
      });
      if (!res.ok) {
        onFeedback?.("Не удалось сохранить плотность", true);
        return;
      }
      setValue(next);
      document.body.dataset.density = next;
      onFeedback?.(next === "compact" ? "Компактный интерфейс" : "Комфортный интерфейс");
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
      <p className="mb-2 text-[13px] font-medium tracking-wide text-[var(--muted)]">
        Плотность интерфейса
      </p>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Компактнее отступы или привычный комфорт
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save("comfort")}
          className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
            value === "comfort"
              ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-white"
              : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:bg-white/[.06]"
          }`}
        >
          Комфорт
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save("compact")}
          className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
            value === "compact"
              ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-white"
              : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:bg-white/[.06]"
          }`}
        >
          Компакт
        </button>
      </div>
    </div>
  );
}
