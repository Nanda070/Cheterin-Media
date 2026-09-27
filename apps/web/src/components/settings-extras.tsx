"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_PLAYER_KEYBINDS,
  KEYBIND_LABELS,
  type PlayerKeyAction,
  type PlayerKeybinds,
} from "@/lib/player/keybinds";
import { SettingsActionButton, SettingsCard } from "@/components/settings-ui";

export function SettingsPlayerKeybinds({
  onFeedback,
}: {
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [binds, setBinds] = useState<PlayerKeybinds>(DEFAULT_PLAYER_KEYBINDS);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/settings/player-keybinds");
      if (!res.ok) return;
      const data = (await res.json()) as { keybinds?: PlayerKeybinds };
      if (data.keybinds) setBinds(data.keybinds);
    })();
  }, []);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/player-keybinds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keybinds: binds }),
      });
      if (!res.ok) throw new Error("save_failed");
      onFeedback?.("Горячие клавиши сохранены");
      try {
        localStorage.setItem("chm_player_keybinds", JSON.stringify(binds));
      } catch {
        /* ignore */
      }
    } catch {
      onFeedback?.("Не удалось сохранить", true);
    } finally {
      setBusy(false);
    }
  }

  const actions = Object.keys(KEYBIND_LABELS) as PlayerKeyAction[];

  return (
    <SettingsCard
      title="Горячие клавиши плеера"
      description="Через запятую: Space, k, ArrowLeft…"
    >
      <div className="space-y-3">
        {actions.map((action) => (
          <label key={action} className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:gap-3">
            <span className="min-w-[9rem] text-[var(--muted-2)]">{KEYBIND_LABELS[action]}</span>
            <input
              className="input flex-1 font-mono text-xs"
              value={binds[action] || DEFAULT_PLAYER_KEYBINDS[action]}
              onChange={(e) => setBinds((prev) => ({ ...prev, [action]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      <div className="mt-5">
        <SettingsActionButton disabled={busy} onClick={() => void save()}>
          {busy ? "…" : "Сохранить клавиши"}
        </SettingsActionButton>
      </div>
    </SettingsCard>
  );
}

export function SettingsBlacklist({
  onFeedback,
}: {
  onFeedback?: (message: string, error?: boolean) => void;
}) {
  const [genres, setGenres] = useState("");
  const [titles, setTitles] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/settings/blacklist");
    if (!res.ok) return;
    const data = (await res.json()) as { genres?: string[]; titles?: string[] };
    setGenres((data.genres || []).join(", "));
    setTitles((data.titles || []).join(", "));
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

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          genres: genres.split(",").map((s) => s.trim()).filter(Boolean),
          titles: titles.split(",").map((s) => s.trim()).filter(Boolean),
        }),
      });
      if (!res.ok) throw new Error("fail");
      onFeedback?.("Чёрный список сохранён");
    } catch {
      onFeedback?.("Ошибка сохранения", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Чёрный список"
      description="Скрывает жанры и тайтлы из «Случайное» и mood."
    >
      <div className="space-y-4">
        <label className="block space-y-2 text-sm">
          <span className="text-[var(--muted)]">Жанры (через запятую)</span>
          <input className="input" value={genres} onChange={(e) => setGenres(e.target.value)} />
        </label>
        <label className="block space-y-2 text-sm">
          <span className="text-[var(--muted)]">Тайтлы / slug / id</span>
          <input className="input" value={titles} onChange={(e) => setTitles(e.target.value)} />
        </label>
        <SettingsActionButton disabled={busy} onClick={() => void save()}>
          {busy ? "…" : "Сохранить"}
        </SettingsActionButton>
      </div>
    </SettingsCard>
  );
}

export type SecurityExtraBlock = "backup" | "loginAlerts" | "autoWatch" | "shikimoriSync";

export function SettingsSecurityExtras({
  initial,
  onFeedback,
  blocks = ["backup", "loginAlerts", "autoWatch", "shikimoriSync"],
}: {
  initial: {
    backupEmail: string | null;
    loginAlertsEnabled: boolean;
    autoWatchMinutes: number | null;
    shikimoriDailySync: boolean;
  };
  onFeedback?: (message: string, error?: boolean) => void;
  blocks?: SecurityExtraBlock[];
}) {
  const [backupEmail, setBackupEmail] = useState(initial.backupEmail || "");
  const [loginAlerts, setLoginAlerts] = useState(initial.loginAlertsEnabled);
  const [autoWatch, setAutoWatch] = useState(
    initial.autoWatchMinutes ? String(initial.autoWatchMinutes) : "",
  );
  const [dailySync, setDailySync] = useState(initial.shikimoriDailySync);
  const [busy, setBusy] = useState(false);

  const show = (b: SecurityExtraBlock) => blocks.includes(b);

  async function save() {
    setBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (show("backup")) body.backupEmail = backupEmail.trim() || null;
      if (show("loginAlerts")) body.loginAlertsEnabled = loginAlerts;
      if (show("autoWatch")) {
        body.autoWatchMinutes = autoWatch.trim() ? Number(autoWatch) : null;
      }
      if (show("shikimoriSync")) body.shikimoriDailySync = dailySync;
      const res = await fetch("/api/settings/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("fail");
      onFeedback?.("Настройки сохранены");
    } catch {
      onFeedback?.("Ошибка сохранения", true);
    } finally {
      setBusy(false);
    }
  }

  const title =
    show("backup") || show("loginAlerts")
      ? "Уведомления о входе"
      : show("autoWatch")
        ? "Авто «Смотрю»"
        : show("shikimoriSync")
          ? "Синхронизация Shikimori"
          : "Дополнительно";

  return (
    <SettingsCard title={title}>
      <div className="space-y-4">
        {show("backup") ? (
          <label className="block space-y-2 text-sm">
            <span className="text-[var(--muted)]">Резервный email</span>
            <input
              className="input"
              type="email"
              value={backupEmail}
              onChange={(e) => setBackupEmail(e.target.value)}
              placeholder="backup@…"
            />
          </label>
        ) : null}
        {show("loginAlerts") ? (
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={loginAlerts}
              onChange={(e) => setLoginAlerts(e.target.checked)}
            />
            Алерты при входе с нового устройства
          </label>
        ) : null}
        {show("autoWatch") ? (
          <label className="block space-y-2 text-sm">
            <span className="text-[var(--muted)]">Минут просмотра (пусто = выкл.)</span>
            <input
              className="input"
              type="number"
              min={1}
              max={120}
              value={autoWatch}
              onChange={(e) => setAutoWatch(e.target.value)}
            />
          </label>
        ) : null}
        {show("shikimoriSync") ? (
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={dailySync}
              onChange={(e) => setDailySync(e.target.checked)}
            />
            Ежедневная синхронизация Shikimori (нужен username)
          </label>
        ) : null}
        <SettingsActionButton disabled={busy} onClick={() => void save()}>
          {busy ? "…" : "Сохранить"}
        </SettingsActionButton>
      </div>
    </SettingsCard>
  );
}
