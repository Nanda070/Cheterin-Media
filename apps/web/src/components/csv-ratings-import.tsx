"use client";

import { useState } from "react";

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
    <div className="rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
      <p className="mb-2 text-[13px] font-medium tracking-wide text-[var(--muted)]">
        Импорт оценок CSV
      </p>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Колонки: <code className="text-xs">shikimori_id,score</code> или{" "}
        <code className="text-xs">slug,score</code> (1–10).
      </p>
      <label className="btn btn-primary inline-flex !rounded-xl text-sm">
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
    </div>
  );
}
