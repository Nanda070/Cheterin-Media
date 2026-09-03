"use client";

import { useState } from "react";
import { SettingsCard, SettingsChoice } from "@/components/settings-ui";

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
    <SettingsCard
      title="Плотность интерфейса"
      description="Компактнее отступы или привычный комфорт"
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        <SettingsChoice
          active={value === "comfort"}
          label="Комфорт"
          disabled={busy}
          onClick={() => void save("comfort")}
        />
        <SettingsChoice
          active={value === "compact"}
          label="Компакт"
          disabled={busy}
          onClick={() => void save("compact")}
        />
      </div>
    </SettingsCard>
  );
}
