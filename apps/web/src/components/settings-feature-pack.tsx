"use client";

import { useEffect, useState } from "react";
import { SettingsCard, SettingsRow, SettingsSelect } from "@/components/settings-ui";
import { syncFranchiseCollapseClient } from "@/lib/search/franchise-pref";

type Feedback = (message: string, error?: boolean) => void;

async function savePrefs(patch: Record<string, unknown>): Promise<boolean> {
  const res = await fetch("/api/settings/prefs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  return res.ok;
}

/** Appearance: search/top franchise collapse. */
export function SettingsFranchiseCollapse({
  searchFranchiseCollapse: initialFranchise,
  onFeedback,
}: {
  searchFranchiseCollapse: boolean;
  onFeedback?: Feedback;
}) {
  const [franchise, setFranchise] = useState(initialFranchise);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    syncFranchiseCollapseClient(initialFranchise);
  }, [initialFranchise]);

  return (
    <SettingsCard
      title="Поиск и топ: франшизы"
      description="Схлопывать сезоны в одну карточку с бейджем S1–S3 или оставить плоский список."
    >
      <SettingsRow
        label="Режим"
        hint={franchise ? "Схлопывание франшиз" : "Плоский (как раньше)"}
      >
        <SettingsSelect
          compact
          disabled={busy}
          value={franchise ? "collapse" : "flat"}
          onChange={async (e) => {
            const next = e.target.value === "collapse";
            setBusy(true);
            try {
              const ok = await savePrefs({ searchFranchiseCollapse: next });
              if (!ok) {
                onFeedback?.("Не удалось сохранить", true);
                return;
              }
              syncFranchiseCollapseClient(next);
              setFranchise(next);
              onFeedback?.("Сохранено");
            } catch {
              onFeedback?.("Ошибка сети", true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <option value="flat">Плоский</option>
          <option value="collapse">Франшизы</option>
        </SettingsSelect>
      </SettingsRow>
    </SettingsCard>
  );
}

type Props = {
  spoilerSafeMode: boolean;
  spoilerBlockEndPct: number;
  eveningSlotMin: number;
  eveningExcludeOngoing: boolean;
  notifyChannelPriority: string | null;
  onFeedback?: Feedback;
};

export function SettingsFeaturePackPrefs({
  spoilerSafeMode: initialSpoiler,
  spoilerBlockEndPct: initialPct,
  eveningSlotMin: initialSlot,
  eveningExcludeOngoing: initialExclude,
  notifyChannelPriority: initialPriority,
  onFeedback,
}: Props) {
  const [spoiler, setSpoiler] = useState(initialSpoiler);
  const [pct, setPct] = useState(initialPct);
  const [slot, setSlot] = useState(initialSlot);
  const [excludeOngoing, setExcludeOngoing] = useState(initialExclude);
  const [busy, setBusy] = useState(false);

  let priorityHint = "сайт → TG → Discord → браузер";
  try {
    if (initialPriority) {
      const p = JSON.parse(initialPriority) as Record<string, number>;
      priorityHint = Object.entries(p)
        .sort((a, b) => a[1] - b[1])
        .map(([k]) => k)
        .join(" → ");
    }
  } catch {
    /* keep default */
  }

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    try {
      const ok = await savePrefs(patch);
      if (!ok) {
        onFeedback?.("Не удалось сохранить", true);
        return false;
      }
      onFeedback?.("Сохранено");
      return true;
    } catch {
      onFeedback?.("Ошибка сети", true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <SettingsCard
        title="Антиспойлер"
        description="Размытие превью следующей серии и мягкий блок перемотки в конец."
      >
        <SettingsRow label="Режим" hint={spoiler ? "вкл" : "выкл"}>
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-white/15 p-0.5 transition checked:bg-[var(--accent)] after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition checked:after:translate-x-4"
            checked={spoiler}
            disabled={busy}
            onChange={async (e) => {
              const next = e.target.checked;
              const ok = await save({ spoilerSafeMode: next });
              if (ok) setSpoiler(next);
            }}
          />
        </SettingsRow>
        <label className="mt-4 block space-y-2 text-sm">
          <span className="text-[13px] text-[var(--muted)]">Зона конца серии, %</span>
          <input
            type="number"
            min={3}
            max={25}
            className="input"
            value={pct}
            disabled={busy || !spoiler}
            onChange={(e) => setPct(Number(e.target.value) || 8)}
            onBlur={async () => {
              const next = Math.min(25, Math.max(3, Math.floor(pct) || 8));
              setPct(next);
              await save({ spoilerBlockEndPct: next });
            }}
          />
        </label>
      </SettingsCard>

      <SettingsCard
        title="Досмотреть за вечер"
        description="Слоты хронометража и фильтр онгоингов на /discover."
      >
        <SettingsRow label="Слот" hint={`${slot} мин`}>
          <SettingsSelect
            compact
            disabled={busy}
            value={slot}
            onChange={async (e) => {
              const next = Number(e.target.value);
              const ok = await save({ eveningSlotMin: next });
              if (ok) setSlot(next);
            }}
          >
            <option value={45}>45 мин</option>
            <option value={90}>90 мин</option>
            <option value={180}>180 мин</option>
          </SettingsSelect>
        </SettingsRow>
        <SettingsRow
          label="Без онгоингов"
          hint={excludeOngoing ? "вкл" : "выкл"}
        >
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-white/15 p-0.5 transition checked:bg-[var(--accent)] after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition checked:after:translate-x-4"
            checked={excludeOngoing}
            disabled={busy}
            onChange={async (e) => {
              const next = e.target.checked;
              const ok = await save({ eveningExcludeOngoing: next });
              if (ok) setExcludeOngoing(next);
            }}
          />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard
        title="Приоритет каналов инбокса"
        description={`Порядок важности: ${priorityHint}. Меняется через «высокий приоритет сайта».`}
      >
        <button
          type="button"
          className="btn btn-ghost w-full !rounded-xl text-sm"
          disabled={busy}
          onClick={async () => {
            const json = JSON.stringify({
              inapp: 1,
              telegram: 2,
              discord: 3,
              browser: 4,
            });
            await save({ notifyChannelPriority: json });
          }}
        >
          Сбросить: сайт выше всего
        </button>
      </SettingsCard>
    </div>
  );
}
