"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ImpersonationBanner({
  username,
  adminUsername,
}: {
  username: string;
  adminUsername: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function exit() {
    setBusy(true);
    try {
      await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear: true }),
      });
      router.refresh();
      router.push("/admin?tab=users");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="sticky top-0 z-[900] border-b border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-center text-sm text-amber-100"
    >
      <span className="font-semibold">Режим «глазами юзера»</span>
      {" — "}
      смотрите как <span className="font-semibold">@{username}</span>
      {" "}
      (вход: @{adminUsername}). Только чтение: пароль и смена настроек недоступны.
      <button
        type="button"
        className="ml-3 inline-flex rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-xs font-bold uppercase tracking-wide hover:bg-amber-500/30 disabled:opacity-50"
        disabled={busy}
        onClick={() => void exit()}
      >
        {busy ? "…" : "Выйти из режима"}
      </button>
    </div>
  );
}
