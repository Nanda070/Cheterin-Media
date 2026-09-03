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
    <div className="flex flex-col gap-5 rounded-2xl border border-white/[.06] bg-white/[.02] p-6 sm:p-7">
      <div className="space-y-2">
        <p className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
          Плотность интерфейса
        </p>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Компактнее отступы или привычный комфорт
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save("comfort")}
          className={`min-h-14 rounded-xl border px-4 py-4 text-sm font-semibold transition ${
            value === "comfort"
              ? "border-[var(--accent)] bg-[var(--accent)]/18 text-white shadow-[inset_0_0_0_1px_rgba(225,29,72,0.35)]"
              : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:border-white/[.14] hover:bg-white/[.06]"
          }`}
        >
          Комфорт
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save("compact")}
          className={`min-h-14 rounded-xl border px-4 py-4 text-sm font-semibold transition ${
            value === "compact"
              ? "border-[var(--accent)] bg-[var(--accent)]/18 text-white shadow-[inset_0_0_0_1px_rgba(225,29,72,0.35)]"
              : "border-white/[.08] bg-white/[.03] text-[var(--muted)] hover:border-white/[.14] hover:bg-white/[.06]"
          }`}
        >
          Компакт
        </button>
      </div>
    </div>
  );
}
