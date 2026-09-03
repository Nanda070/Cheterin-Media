"use client";

import { useState } from "react";

const OPTIONS = [
  { value: "private", label: "Только я" },
  { value: "friends", label: "Друзья" },
  { value: "followers", label: "Друзья и подписчики" },
  { value: "public", label: "Все" },
] as const;

const PRESETS = [
  { value: "private" as const, label: "Закрытый", hint: "Только ты" },
  { value: "friends" as const, label: "Друзья", hint: "Круг друзей" },
  { value: "public" as const, label: "Публичный", hint: "Открыто всем" },
];

function presetActive(current: string, preset: "private" | "friends" | "public") {
  if (preset === "friends") return current === "friends" || current === "followers";
  return current === preset;
}

export function PrivacySettings({
  initial,
  onFeedback,
}: {
  initial: string;
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(next: string) {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/settings/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityVisible: next }),
      });
      if (!res.ok) {
        setError("Не удалось сохранить");
        return;
      }
      setValue(next);
      setMsg("Сохранено");
      onFeedback?.("Приватность активности сохранена");
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-5 rounded-2xl border border-white/[.06] bg-white/[.02] p-6 sm:p-7">
      <div className="space-y-2">
        <p className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
          Приватность активности
        </p>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Кто видит «смотрит сейчас» и ленту друзей
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {PRESETS.map((preset) => {
          const active = presetActive(value, preset.value);
          return (
            <button
              key={preset.value}
              type="button"
              disabled={busy}
              onClick={() => void save(preset.value)}
              className={`min-h-[4.75rem] rounded-2xl border px-4 py-5 text-left transition ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent)]/18 text-white shadow-[inset_0_0_0_1px_rgba(225,29,72,0.35)]"
                  : "border-white/[.08] bg-white/[.03] text-[var(--muted-2)] hover:border-white/[.14] hover:bg-white/[.06]"
              }`}
            >
              <span className="block text-base font-bold tracking-wide">{preset.label}</span>
              <span className="mt-1.5 block text-xs leading-snug text-[var(--muted)]">{preset.hint}</span>
            </button>
          );
        })}
      </div>
      <div className="space-y-2">
        <p className="text-[12px] font-medium tracking-wide text-[var(--muted)]">
          Подробнее
        </p>
        <select
          className="catalog-sort-select w-full max-w-sm"
          value={value}
          disabled={busy}
          onChange={(e) => void save(e.target.value)}
        >
          {OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}

export function ShikimoriImport({
  initialUsername,
  oauthConfigured = false,
  oauthLinked = false,
  onFeedback,
}: {
  initialUsername?: string | null;
  oauthConfigured?: boolean;
  oauthLinked?: boolean;
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [username, setUsername] = useState(initialUsername || "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function importLists() {
    const name = username.trim();
    if (!name) return;
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/lists/shikimori", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import", username: name }),
      });
      const data = (await res.json()) as { error?: string; imported?: number };
      if (res.status === 404) {
        setError("Пользователь Shikimori не найден");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Импорт не удался");
        return;
      }
      setMsg(
        typeof data.imported === "number"
          ? `Импортировано записей: ${data.imported}`
          : "Импорт завершён",
      );
      onFeedback?.(
        typeof data.imported === "number" ? `Импортировано записей: ${data.imported}` : "Импорт завершён",
      );
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col gap-5 rounded-2xl border border-white/[.06] bg-white/[.02] p-6 sm:p-7">
      <div className="space-y-2">
        <p className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
          Shikimori
        </p>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Импорт списков по публичному юзернейму
          {oauthConfigured ? " · OAuth для синхронизации изменений" : ""}
        </p>
      </div>
      {oauthConfigured ? (
        <div>
          {oauthLinked ? (
            <p className="text-sm text-[var(--success)]">Shikimori привязан — изменения списков синхронизируются</p>
          ) : (
            <a href="/api/auth/shikimori" className="btn btn-ghost text-sm">
              Привязать Shikimori (OAuth)
            </a>
          )}
        </div>
      ) : null}
      <div className="flex max-w-md flex-wrap gap-3">
        <input
          className="input min-w-[10rem] flex-1"
          placeholder="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-primary text-sm"
          disabled={busy}
          onClick={() => void importLists()}
        >
          {busy ? "…" : "Импорт"}
        </button>
      </div>
      {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
