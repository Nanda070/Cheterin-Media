"use client";

import { useEffect, useState } from "react";
import { clearGuestData, getGuestProgress } from "@/lib/guest/storage";

export function GuestMerge({ enabled }: { enabled: boolean }) {
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const key = "chetmedia.guest.merged";
    if (sessionStorage.getItem(key)) return;

    const progress = getGuestProgress();
    if (!progress.length) {
      sessionStorage.setItem(key, "1");
      return;
    }

    void fetch("/api/guest/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ progress }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { merged?: number };
        clearGuestData();
        sessionStorage.setItem(key, "1");
        setStatus(`Перенесли гостевой прогресс: ${data.merged || 0}`);
      })
      .catch(() => undefined);
  }, [enabled]);

  if (!status) return null;
  return (
    <div className="page-wrap pt-4">
      <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm">
        {status}
      </div>
    </div>
  );
}
