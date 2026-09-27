"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  browserSupportsWebAuthn,
  startRegistration,
} from "@simplewebauthn/browser";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import {
  SettingsActionButton,
  SettingsCard,
  SettingsRow,
} from "@/components/settings-ui";
import { subscribeNever } from "@/lib/react/client-store";

type Prefs = {
  hideCompletedCatalog?: boolean;
  guestMode?: boolean;
  trafficCapGb?: number | null;
  cdnPolicy?: string;
  leaderboardOptIn?: boolean;
  hasParentalPin?: boolean;
  referralCode?: string | null;
  isPatron?: boolean;
  earnedTitles?: string[];
};

type PasskeyRow = {
  id: string;
  deviceName: string | null;
  createdAt: string;
};

export type MegaPanelSection = "player" | "security" | "privacy" | "extras";

type Props = {
  sections: MegaPanelSection[];
};

export function SettingsMegaPanel({ sections }: Props) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [passkeys, setPasskeys] = useState<PasskeyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [cap, setCap] = useState("");
  const [apiKey, setApiKey] = useState<string | null>(null);
  const webauthnOk = useSyncExternalStore(
    subscribeNever,
    () => browserSupportsWebAuthn(),
    () => false,
  );

  const show = (s: MegaPanelSection) => sections.includes(s);

  const load = useCallback(async () => {
    const res = await fetch("/api/mega?kind=me");
    if (!res.ok) return;
    const data = (await res.json()) as { prefs?: Prefs; passkeys?: PasskeyRow[] };
    setPrefs(data.prefs || {});
    setPasskeys(data.passkeys || []);
    setCap(data.prefs?.trafficCapGb != null ? String(data.prefs.trafficCapGb) : "");
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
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

  async function registerPasskey() {
    setBusy(true);
    setMsg(null);
    try {
      if (!browserSupportsWebAuthn()) {
        setMsg("Браузер не поддерживает Passkeys / WebAuthn");
        return;
      }
      const optRes = await fetch("/api/auth/passkey/register/options", { method: "POST" });
      const optData = (await optRes.json()) as {
        error?: string;
        challengeId?: string;
        options?: PublicKeyCredentialCreationOptionsJSON;
      };
      if (!optRes.ok || !optData.challengeId || !optData.options) {
        setMsg(
          optData.error === "rate_limited"
            ? "Слишком много попыток — подожди"
            : "Не удалось начать регистрацию Passkey",
        );
        return;
      }

      let attestation: RegistrationResponseJSON;
      try {
        attestation = await startRegistration({ optionsJSON: optData.options });
      } catch {
        setMsg("Регистрация отменена или недоступна на этом устройстве");
        return;
      }

      const verifyRes = await fetch("/api/auth/passkey/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: attestation,
          deviceName: "Это устройство",
        }),
      });
      const verifyData = (await verifyRes.json()) as { error?: string };
      if (!verifyRes.ok) {
        setMsg(
          verifyData.error === "already_registered"
            ? "Этот Passkey уже привязан"
            : "Не удалось сохранить Passkey",
        );
        return;
      }
      setMsg("Passkey добавлен");
      await load();
    } catch {
      setMsg("Ошибка Passkey");
    } finally {
      setBusy(false);
    }
  }

  async function removePasskey(id: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/auth/passkey", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("fail");
      setMsg("Passkey удалён");
      await load();
    } catch {
      setMsg("Не удалось удалить Passkey");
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
            <div className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--background)]/40 p-3.5">
              <div>
                <p className="text-sm font-medium">Passkeys</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  Вход без пароля через Face ID / отпечаток / ключ безопасности. Нужен HTTPS (или
                  localhost).
                </p>
              </div>
              {passkeys.length ? (
                <ul className="space-y-2">
                  {passkeys.map((pk) => (
                    <li
                      key={pk.id}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {pk.deviceName || "Passkey"}
                        <span className="ml-2 text-xs text-[var(--muted)]">
                          {new Date(pk.createdAt).toLocaleDateString("ru-RU")}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="shrink-0 text-xs text-[var(--danger)] hover:underline"
                        disabled={busy}
                        onClick={() => void removePasskey(pk.id)}
                      >
                        Удалить
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--muted)]">Пока нет привязанных Passkey</p>
              )}
              <SettingsActionButton
                variant="ghost"
                disabled={busy || !webauthnOk}
                onClick={() => void registerPasskey()}
              >
                {webauthnOk ? "Добавить Passkey" : "Passkey недоступен в этом браузере"}
              </SettingsActionButton>
            </div>
          </div>
        </SettingsCard>
      ) : null}

      {show("privacy") ? (
        <SettingsCard title="Профили и рейтинг">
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
            <p className="mt-4 break-all text-xs text-[var(--muted)]">
              Ключ (один раз): {apiKey}
              <br />
              Заголовок: <code className="text-[var(--fg)]">X-Api-Key</code> (не{" "}
              <code className="text-[var(--fg)]">?key=</code>).
            </p>
          ) : null}
        </SettingsCard>
      ) : null}

      {msg ? <p className="text-sm text-[var(--accent)]">{msg}</p> : null}
    </div>
  );
}
