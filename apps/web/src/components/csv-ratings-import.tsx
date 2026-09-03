"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings-ui";

export function CsvRatingsImport({
  onFeedback,
}: {
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setBusy(true);
    try {
      const text = await file.text();
      const res = await fetch("/api/ratings/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: text }),
      });
      const data = (await res.json()) as { imported?: number; error?: string };
      if (!res.ok) {
        onFeedback?.(data.error || "Импорт не удался", true);
        return;
      }
      onFeedback?.(`Импортировано оценок: ${data.imported ?? 0}`);
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Импорт оценок CSV"
      description={
        <>
          Колонки: <code className="text-xs">shikimori_id,score</code> или{" "}
          <code className="text-xs">slug,score</code> (1–10).
        </>
      }
    >
      <label className="btn btn-primary flex w-full !rounded-xl !px-4 !py-2.5 text-sm">
        {busy ? "…" : "Выбрать CSV"}
        <input
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onFile(f);
            e.target.value = "";
          }}
        />
      </label>
    </SettingsCard>
  );
}
