"use client";

import { useState } from "react";
import { SettingsCard } from "@/components/settings-ui";

export function ValqauymBadgeSetting({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !on;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/valqauym", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ show: next }),
      });
      if (!res.ok) setError("Не удалось сохранить");
      else setOn(next);
    } catch {
      setError("Ошибка сети");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      className="mb-8"
      title="Бейдж Val Qauym"
      description="Показывать в профиле бейдж участника сервера Val Qauym."
    >
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" checked={on} disabled={busy} onChange={toggle} />
        {on ? "Показывается" : "Скрыт"}
      </label>
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
    </SettingsCard>
  );
}
