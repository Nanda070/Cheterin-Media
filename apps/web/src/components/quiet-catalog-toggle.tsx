"use client";

import { useState } from "react";
import { SettingsCard, SettingsChoice } from "@/components/settings-ui";

export function QuietCatalogToggle({
  initial,
  onFeedback,
}: {
  initial: boolean;
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function save(next: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/settings/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quietCatalog: next }),
      });
      if (!res.ok) {
        onFeedback?.("Не удалось сохранить тихий каталог", true);
        return;
      }
      setOn(next);
      onFeedback?.(next ? "Тихий каталог включён" : "Тихий каталог выключен");
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Тихий каталог"
      description="Скрывает онгоинги и смещает акцент на завершённые тайтлы."
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        <SettingsChoice
          active={!on}
          label="Выключен"
          disabled={busy}
          onClick={() => void save(false)}
        />
        <SettingsChoice
          active={on}
          label="Включён"
          disabled={busy}
          onClick={() => void save(true)}
        />
      </div>
    </SettingsCard>
  );
}
