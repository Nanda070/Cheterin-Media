"use client";

import { useState } from "react";

type Props = {
  onFeedback?: (message: string, error?: boolean) => void;
};

export function AccountExportButton({ onFeedback }: Props) {
  const [busy, setBusy] = useState(false);

  async function downloadAll() {
    setBusy(true);
    try {
      const res = await fetch("/api/account/export");
      if (res.status === 401) {
        onFeedback?.("Нужен вход", true);
        return;
      }
      if (!res.ok) {
        onFeedback?.("Не удалось скачать данные", true);
        return;
      }
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chetmedia-account-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onFeedback?.("Архив «всё обо мне» скачан");
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void downloadAll()}
      className="btn btn-primary w-full !rounded-xl !px-4 !py-2.5 text-sm"
    >
      {busy ? "Готовим файл…" : "Скачать всё обо мне"}
    </button>
  );
}
