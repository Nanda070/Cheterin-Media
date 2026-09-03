"use client";

import { useCallback, useEffect, useState } from "react";
import {
  SettingsActionButton,
  SettingsCard,
  SettingsRow,
} from "@/components/settings-ui";

type Prefs = {
  hideCompletedCatalog?: boolean;
  guestMode?: boolean;
  trafficCapGb?: number | null;
  cdnPolicy?: string;
  weeklyEpGoal?: number | null;
  weeklyEpProgress?: number;
  leaderboardOptIn?: boolean;
  hasParentalPin?: boolean;
  referralCode?: string | null;
  isPatron?: boolean;
  earnedTitles?: string[];
};

export type MegaPanelSection = "player" | "security" | "privacy" | "lists" | "extras";

type Props = {
  sections: MegaPanelSection[];
};

export function SettingsMegaPanel({ sections }: Props) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [goal, setGoal] = useState("");
  const [cap, setCap] = useState("");
  const [apiKey, setApiKey] = useState<string | null>(null);

  const show = (s: MegaPanelSection) => sections.includes(s);

  const load = useCallback(async () => {
    const res = await fetch("/api/mega?kind=me");
    if (!res.ok) return;
    const data = (await res.json()) as { prefs?: Prefs };
    setPrefs(data.prefs || {});
    setGoal(data.prefs?.weeklyEpGoal ? String(data.prefs.weeklyEpGoal) : "");
    setCap(data.prefs?.trafficCapGb != null ? String(data.prefs.trafficCapGb) : "");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/mega", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_prefs", ...patch }),
      });
      if (!res.ok) throw new Error("fail");
      setMsg("Сохранено");
      await load();
    } catch {
      setMsg("Ошибка");
    } finally {
      setBusy(false);
    }
  }

  if (!prefs) {
    return <p className="text-sm text-[var(--muted)]">Загрузка расширенных настроек…</p>;
  }

  return (
    <div className={`space-y-5 ${sections.length === 1 ? "h-full" : ""}`.trim()}>
      {show("player") ? (
        <SettingsCard title="Каталог и трафик">
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={Boolean(prefs.hideCompletedCatalog)}
                onChange={(e) => void save({ hideCompletedCatalog: e.target.checked })}
              />
              Скрывать завершённое в каталоге
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              <label className="block min-w-0 flex-1 space-y-2 text-sm">
                <span className="text-[var(--muted)]">Лимит трафика ГБ/день</span>
                <input
                  className="input"
                  value={cap}
                  onChange={(e) => setCap(e.target.value)}
                />
              </label>
              <SettingsActionButton
                variant="ghost"
                className="sm:w-auto sm:min-w-[5.5rem] sm:shrink-0"
                disabled={busy}
                onClick={() => void save({ trafficCapGb: cap.trim() ? Number(cap) : null })}
              >
                OK
              </SettingsActionButton>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="text-[var(--muted)]">CDN:</span>
              <button
                type="button"
                className={
                  prefs.cdnPolicy === "save"
                    ? "font-semibold text-[var(--accent)]"
                    : "text-[var(--muted-2)] hover:text-white"
                }
                onClick={() => void save({ cdnPolicy: "save" })}
              >
                экономия
              </button>
              <button
                type="button"
                className={
                  prefs.cdnPolicy !== "save"
                    ? "font-semibold text-[var(--accent)]"
                    : "text-[var(--muted-2)] hover:text-white"
                }
                onClick={() => void save({ cdnPolicy: "quality" })}
              >
                качество
              </button>
            </div>
          </div>
        </SettingsCard>
      ) : null}

      {show("security") ? (
        <SettingsCard title="Гостевой режим и PIN">
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={Boolean(prefs.guestMode)}
                onChange={(e) => void save({ guestMode: e.target.checked })}
              />
              Гостевой режим (скрыть историю на чужом ПК)
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              <label className="block min-w-0 flex-1 space-y-2 text-sm">
                <span className="text-[var(--muted)]">Parental PIN (4–8 цифр, пусто = выкл)</span>
                <input
                  className="input"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  inputMode="numeric"
                  placeholder={prefs.hasParentalPin ? "••••" : ""}
                />
              </label>
              <SettingsActionButton
                variant="ghost"
                className="sm:w-auto sm:min-w-[8rem] sm:shrink-0"
                onClick={() => void save({ parentalPin: pin })}
              >
                Сохранить PIN
              </SettingsActionButton>
            </div>
            <SettingsActionButton
              variant="ghost"
              onClick={async () => {
                await fetch("/api/mega", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "register_passkey_stub",
                    deviceName: "Это устройство",
                  }),
                });
                setMsg("Passkey-заготовка создана");
              }}
            >
              Passkey (MVP)
            </SettingsActionButton>
          </div>
        </SettingsCard>
      ) : null}

      {show("privacy") ? (
        <SettingsCard tall className={sections.length === 1 ? "h-full" : ""} title="Профили и рейтинг">
          <div className="flex flex-1 flex-col gap-4">
            <SettingsRow label="Участвовать в сезонном рейтинге зрителей">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={Boolean(prefs.leaderboardOptIn)}
                onChange={(e) => void save({ leaderboardOptIn: e.target.checked })}
              />
            </SettingsRow>
            <SettingsActionButton
              variant="ghost"
              onClick={async () => {
                await fetch("/api/mega", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "add_profile", name: "Семья", kind: "family" }),
                });
                setMsg("Профиль добавлен");
              }}
            >
              + Профиль семьи
            </SettingsActionButton>
            {prefs.referralCode ? (
              <p className="text-xs text-[var(--muted)]">Реферал: {prefs.referralCode}</p>
            ) : null}
            {prefs.isPatron ? (
              <p className="text-sm text-[var(--accent)]">Patron badge активен (без paywall контента)</p>
            ) : null}
          </div>
        </SettingsCard>
      ) : null}

      {show("lists") ? (
        <SettingsCard title="Цель и экспорт" description="Недельная цель эпизодов и выгрузка в другие сервисы.">
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              <label className="block min-w-0 flex-1 space-y-2 text-sm">
                <span className="text-[var(--muted)]">Цель эпизодов / неделя</span>
                <input
                  className="input"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                />
              </label>
              <SettingsActionButton
                className="sm:w-auto sm:min-w-[5.5rem] sm:shrink-0"
                disabled={busy}
                onClick={() => void save({ weeklyEpGoal: goal.trim() ? Number(goal) : null })}
              >
                OK
              </SettingsActionButton>
            </div>
            {prefs.weeklyEpGoal ? (
              <p className="text-xs text-[var(--muted)]">
                Прогресс: {prefs.weeklyEpProgress || 0}/{prefs.weeklyEpGoal}
              </p>
            ) : null}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <a
                className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm"
                href="/api/lists/export?format=mal"
              >
                Export MAL JSON
              </a>
              <a
                className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm"
                href="/api/lists/export?format=anilist"
              >
                Export AniList JSON
              </a>
            </div>
          </div>
        </SettingsCard>
      ) : null}

      {show("extras") ? (
        <SettingsCard title="Fan API" description="Ключ для ботов и сторонних интеграций.">
          <SettingsActionButton
            variant="ghost"
            onClick={async () => {
              const res = await fetch("/api/mega", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "fan_api_key", label: "fan-bot" }),
              });
              const data = (await res.json()) as { apiKey?: string };
              if (data.apiKey) setApiKey(data.apiKey);
            }}
          >
            Fan API key
          </SettingsActionButton>
          {apiKey ? (
            <p className="mt-4 break-all text-xs text-[var(--muted)]">Ключ (один раз): {apiKey}</p>
          ) : null}
        </SettingsCard>
      ) : null}

      {msg ? <p className="text-sm text-[var(--accent)]">{msg}</p> : null}
    </div>
  );
}
