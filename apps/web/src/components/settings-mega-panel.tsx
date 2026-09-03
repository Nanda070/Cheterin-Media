"use client";

import { useCallback, useEffect, useState } from "react";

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
    <div className="space-y-5">
      {show("player") ? (
        <section className="space-y-5 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
          <h3 className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Каталог и трафик
          </h3>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={Boolean(prefs.hideCompletedCatalog)}
              onChange={(e) => void save({ hideCompletedCatalog: e.target.checked })}
            />
            Скрывать завершённое в каталоге
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              Лимит трафика ГБ/день
              <input
                className="mt-2 block w-24 rounded-lg border border-white/10 bg-transparent px-2 py-1.5"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={busy}
              className="rounded-lg border border-white/10 px-3 py-2 text-sm"
              onClick={() => void save({ trafficCapGb: cap.trim() ? Number(cap) : null })}
            >
              OK
            </button>
          </div>
          <div className="flex gap-3 text-sm">
            <span>CDN:</span>
            <button
              type="button"
              className={prefs.cdnPolicy === "save" ? "font-semibold text-[var(--accent)]" : ""}
              onClick={() => void save({ cdnPolicy: "save" })}
            >
              экономия
            </button>
            <button
              type="button"
              className={prefs.cdnPolicy !== "save" ? "font-semibold text-[var(--accent)]" : ""}
              onClick={() => void save({ cdnPolicy: "quality" })}
            >
              качество
            </button>
          </div>
        </section>
      ) : null}

      {show("security") ? (
        <section className="space-y-5 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
          <h3 className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Гостевой режим и PIN
          </h3>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={Boolean(prefs.guestMode)}
              onChange={(e) => void save({ guestMode: e.target.checked })}
            />
            Гостевой режим (скрыть историю на чужом ПК)
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              Parental PIN (4–8 цифр, пусто = выкл)
              <input
                className="mt-2 block w-40 rounded-lg border border-white/10 bg-transparent px-2 py-1.5"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                inputMode="numeric"
                placeholder={prefs.hasParentalPin ? "••••" : ""}
              />
            </label>
            <button
              type="button"
              className="rounded-lg border border-white/10 px-3 py-2 text-sm"
              onClick={() => void save({ parentalPin: pin })}
            >
              Сохранить PIN
            </button>
          </div>
          <button
            type="button"
            className="rounded-lg border border-white/10 px-3 py-2 text-sm"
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
          </button>
        </section>
      ) : null}

      {show("privacy") ? (
        <section className="flex h-full flex-col gap-5 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
          <h3 className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Профили и рейтинг
          </h3>
          <label className="flex items-center gap-3 text-sm leading-relaxed">
            <input
              type="checkbox"
              checked={Boolean(prefs.leaderboardOptIn)}
              onChange={(e) => void save({ leaderboardOptIn: e.target.checked })}
            />
            Участвовать в сезонном рейтинге зрителей
          </label>
          <button
            type="button"
            className="w-fit rounded-lg border border-white/10 px-4 py-2.5 text-sm"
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
          </button>
          {prefs.referralCode ? (
            <p className="text-xs text-[var(--muted)]">Реферал: {prefs.referralCode}</p>
          ) : null}
          {prefs.isPatron ? (
            <p className="text-sm text-[var(--accent)]">Patron badge активен (без paywall контента)</p>
          ) : null}
        </section>
      ) : null}

      {show("lists") ? (
        <section className="space-y-5 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
          <h3 className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Цель и экспорт
          </h3>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              Цель эпизодов / неделя
              <input
                className="mt-2 block w-24 rounded-lg border border-white/10 bg-transparent px-2 py-1.5"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={busy}
              className="rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-sm font-semibold text-[var(--accent)]"
              onClick={() => void save({ weeklyEpGoal: goal.trim() ? Number(goal) : null })}
            >
              OK
            </button>
            {prefs.weeklyEpGoal ? (
              <span className="text-xs text-[var(--muted)]">
                Прогресс: {prefs.weeklyEpProgress || 0}/{prefs.weeklyEpGoal}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              className="rounded-lg border border-white/10 px-3 py-2 text-sm"
              href="/api/lists/export?format=mal"
            >
              Export MAL JSON
            </a>
            <a
              className="rounded-lg border border-white/10 px-3 py-2 text-sm"
              href="/api/lists/export?format=anilist"
            >
              Export AniList JSON
            </a>
          </div>
        </section>
      ) : null}

      {show("extras") ? (
        <section className="space-y-5 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
          <h3 className="text-[13px] font-medium tracking-wide text-[var(--muted)]">Fan API</h3>
          <button
            type="button"
            className="rounded-lg border border-white/10 px-3 py-2 text-sm"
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
          </button>
          {apiKey ? (
            <p className="break-all text-xs text-[var(--muted)]">Ключ (один раз): {apiKey}</p>
          ) : null}
        </section>
      ) : null}

      {msg ? <p className="text-sm text-[var(--accent)]">{msg}</p> : null}
    </div>
  );
}
