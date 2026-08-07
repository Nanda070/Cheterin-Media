"use client";

import { useState } from "react";

type Props = {
  className?: string;
  /** Compact inline buttons for page headers. */
  compact?: boolean;
};

export function ListExportButtons({ className = "", compact = false }: Props) {
  const [busy, setBusy] = useState<"json" | "csv" | "shiki" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(format: "json" | "csv") {
    setBusy(format);
    setError(null);
    try {
      const res = await fetch(`/api/lists/export?format=${format}`);
      if (res.status === 401) {
        setError("Нужен вход");
        return;
      }
      if (!res.ok) {
        setError("Не удалось экспортировать");
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] || `chetmedia-lists.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Ошибка сети");
    } finally {
      setBusy(null);
    }
  }

  async function downloadShikimori() {
    setBusy("shiki");
    setError(null);
    try {
      const res = await fetch("/api/lists/shikimori?format=shikimori");
      if (res.status === 401) {
        setError("Нужен вход");
        return;
      }
      if (!res.ok) {
        setError("Не удалось экспортировать");
        return;
      }
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "chetmedia-shikimori.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Ошибка сети");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={className}>
      <div className={`flex flex-wrap items-center gap-2 ${compact ? "" : "mt-1"}`}>
        {!compact ? (
          <p className="mr-1 w-full text-sm text-[var(--muted)] sm:w-auto">
            Скачать все статусы и свои списки
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-2 text-sm"
          disabled={busy !== null}
          onClick={() => void download("json")}
        >
          {busy === "json" ? "…" : "JSON"}
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-2 text-sm"
          disabled={busy !== null}
          onClick={() => void download("csv")}
        >
          {busy === "csv" ? "…" : "CSV"}
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-2 text-sm"
          disabled={busy !== null}
          onClick={() => void downloadShikimori()}
        >
          {busy === "shiki" ? "…" : "Shikimori JSON"}
        </button>
      </div>
      {error ? <p className="mt-2 text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
