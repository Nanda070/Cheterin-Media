"use client";

import { useEffect, useState, useTransition } from "react";

type FlagRow = {
  key: string;
  enabled: boolean;
  rolloutPercent: number;
  envForcedOff: boolean;
  updatedAt: string | null;
};

const LABELS: Record<string, string> = {
  shorts: "Шортс",
  threads: "Чреды",
  new_player_ui: "Новый порядок провайдеров (A/B)",
};

export function AdminFlagsPanel() {
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reload() {
    startTransition(async () => {
      setError(null);
      try {
        const res = await fetch("/api/admin/flags");
        const data = (await res.json()) as { flags?: FlagRow[]; error?: string };
        if (!res.ok) {
          setError(data.error || "Ошибка загрузки");
          return;
        }
        setFlags(data.flags || []);
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  useEffect(() => {
    reload();
  }, []);

  function toggle(key: string, enabled: boolean) {
    startTransition(async () => {
      setError(null);
      try {
        const res = await fetch("/api/admin/flags", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key, enabled }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Не удалось сохранить");
          return;
        }
        reload();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  function setRollout(key: string, rolloutPercent: number) {
    startTransition(async () => {
      setError(null);
      try {
        const res = await fetch("/api/admin/flags", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key, rolloutPercent }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Не удалось сохранить");
          return;
        }
        reload();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <section className="mt-8 rounded-2xl border border-white/[.08] bg-[#0e0e0e] p-5">
      <h2 className="font-logo text-xl font-bold">Флаги функций</h2>
      <p className="mt-1 text-sm text-white/45">
        Переключатели разделов и A/B раскатка (0–100%). Env FEATURE_DISABLE_* имеет приоритет.
      </p>
      <div className="mt-4 space-y-3">
        {flags.map((f) => (
          <div
            key={f.key}
            className="rounded-xl border border-white/[.06] bg-white/[.02] px-4 py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">{LABELS[f.key] || f.key}</p>
                {f.envForcedOff ? (
                  <p className="text-xs text-[var(--danger)]">Заблокировано env</p>
                ) : null}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-[var(--muted-2)]">
                  {f.enabled && !f.envForcedOff ? "Включено" : "Выключено"}
                </span>
                <button
                  type="button"
                  className={`admin-toggle ${f.enabled && !f.envForcedOff ? "is-on" : ""}`}
                  aria-label={f.enabled && !f.envForcedOff ? "Включено" : "Выключено"}
                  aria-pressed={f.enabled && !f.envForcedOff}
                  disabled={pending || f.envForcedOff}
                  onClick={() => toggle(f.key, !f.enabled)}
                />
              </div>
            </div>
            {!f.envForcedOff ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="text-xs text-[var(--muted)]">
                  Раскатка: {f.rolloutPercent}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={f.rolloutPercent}
                  disabled={pending}
                  className="admin-range max-w-xs flex-1"
                  onChange={(e) =>
                    setRollout(f.key, Number(e.target.value))
                  }
                />
              </div>
            ) : null}
          </div>
        ))}
        {!flags.length && !pending ? (
          <p className="text-sm text-[var(--muted)]">Нет данных</p>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
    </section>
  );
}
