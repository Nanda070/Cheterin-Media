"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings-ui";

export function AnixartListsImport({
  onFeedback,
  onDiff,
}: {
  onFeedback?: (message: string, error?: boolean) => void;
  onDiff?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const text = await file.text();
      const res = await fetch("/api/lists/anixart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as {
        added?: number;
        updated?: number;
        imported?: number;
        unmatched?: number;
        skipped?: number;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        const err =
          data.message ||
          (data.error === "rate_limited"
            ? "Слишком много импортов. Подождите."
            : data.error || "Импорт не удался");
        setError(err);
        onFeedback?.(err, true);
        return;
      }
      const added = data.added ?? data.imported ?? 0;
      const updated = data.updated ?? 0;
      const unmatched = data.unmatched ?? 0;
      const summary = `Добавлено: ${added}, обновлено: ${updated}, не найдено: ${unmatched}`;
      setMsg(summary);
      onFeedback?.(summary);
      onDiff?.();
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Импорт из Anixart"
      description={
        <>
          Загрузите экспорт закладок из приложения Anixart: Профиль → Настройки →
          Управление данными → Экспорт закладок.
        </>
      }
    >
      <div className="space-y-3">
        <label className="btn btn-primary flex w-full !rounded-xl !px-4 !py-2.5 text-sm">
          {busy ? "…" : "Выбрать файл Anixart"}
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = "";
            }}
          />
        </label>
        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
    </SettingsCard>
  );
}
