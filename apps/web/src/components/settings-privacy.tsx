"use client";

import { useState } from "react";
import {
  SettingsActionButton,
  SettingsCard,
  SettingsChoice,
  SettingsChoiceGrid,
  SettingsSelect,
} from "@/components/settings-ui";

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
    <SettingsCard
      tall
      title="Приватность активности"
      description="Кто видит «смотрит сейчас» и ленту друзей"
    >
      <div className="flex flex-1 flex-col gap-5">
        <SettingsChoiceGrid>
          {PRESETS.map((preset) => (
            <SettingsChoice
              key={preset.value}
              active={presetActive(value, preset.value)}
              label={preset.label}
              hint={preset.hint}
              disabled={busy}
              onClick={() => void save(preset.value)}
            />
          ))}
        </SettingsChoiceGrid>
        <div className="space-y-2">
          <p className="text-[12px] font-medium tracking-wide text-[var(--muted)]">Подробнее</p>
          <SettingsSelect
            value={value}
            disabled={busy}
            onChange={(e) => void save(e.target.value)}
          >
            {OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </SettingsSelect>
        </div>
        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
    </SettingsCard>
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
        typeof data.imported === "number"
          ? `Импортировано записей: ${data.imported}`
          : "Импорт завершён",
      );
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Shikimori"
      description={
        oauthConfigured
          ? "Импорт списков по публичному юзернейму · OAuth для синхронизации изменений"
          : "Импорт списков по публичному юзернейму"
      }
    >
      <div className="space-y-4">
        {oauthConfigured ? (
          oauthLinked ? (
            <p className="text-sm text-[var(--success)]">
              Shikimori привязан — изменения списков синхронизируются
            </p>
          ) : (
            <a href="/api/auth/shikimori" className="btn btn-ghost w-full !rounded-xl text-sm">
              Привязать Shikimori (OAuth)
            </a>
          )
        ) : null}
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            className="input min-w-0 flex-1"
            placeholder="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <SettingsActionButton
            className="sm:w-auto sm:min-w-[7.5rem] sm:shrink-0"
            disabled={busy}
            onClick={() => void importLists()}
          >
            {busy ? "…" : "Импорт"}
          </SettingsActionButton>
        </div>
        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
    </SettingsCard>
  );
}
