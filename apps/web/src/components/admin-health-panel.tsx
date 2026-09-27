"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminHealth } from "@/lib/admin/types";
import { AdminCachePanel } from "@/components/admin-cache-panel";
import { AdminDbPanel } from "@/components/admin-db-panel";
import { AdminMegaPanel } from "@/components/admin-mega-panel";

function Status({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok?: boolean | null;
}) {
  const tone =
    ok === true
      ? "text-[var(--success)]"
      : ok === false
        ? "text-[var(--danger)]"
        : "text-[var(--fg)]";
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-4">
      <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</p>
      <p className={`mt-1 font-logo text-xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

export function AdminHealthPanel() {
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/health");
      const data = (await res.json()) as AdminHealth & { error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка загрузки");
      setHealth(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setLoading(false);
    }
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

  if (loading) {
    return <p className="text-sm text-[var(--muted)]">Загрузка…</p>;
  }
  if (error || !health) {
    return <p className="text-sm text-[var(--danger)]">{error || "Нет данных"}</p>;
  }

  const ramLabel =
    health.ramUsedMb != null && health.ramTotalMb != null
      ? `${health.ramUsedMb} / ${health.ramTotalMb} МБ`
      : "n/a";
  const swapLabel =
    health.swapUsedMb != null && health.swapTotalMb != null
      ? `${health.swapUsedMb} / ${health.swapTotalMb} МБ`
      : "n/a";

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Status
          label="Связь с Bridge"
          value={health.bridgeOk ? "доступен" : "недоступен"}
          ok={health.bridgeOk}
        />
        <Status
          label="Каталог"
          value={
            health.catalogTotal === null
              ? health.bridgeOk
                ? "n/a"
                : "—"
              : String(health.catalogTotal)
          }
          ok={health.catalogTotal !== null ? true : null}
        />
        <Status label="Память процесса" value={`${health.processRssMb} МБ`} />
        <Status label="Аптайм процесса" value={health.processUptime} />
        <Status
          label="ОЗУ сервера"
          value={ramLabel}
          ok={
            health.ramUsedMb != null && health.ramTotalMb != null
              ? health.ramUsedMb / health.ramTotalMb < 0.9
              : null
          }
        />
        <Status
          label="Swap сервера"
          value={swapLabel}
          ok={
            health.swapUsedMb != null && health.swapTotalMb
              ? health.swapUsedMb / Math.max(health.swapTotalMb, 1) < 0.5
              : null
          }
        />
        <Status
          label="SMTP"
          value={health.smtpConfigured ? "настроен" : "не настроен"}
          ok={health.smtpConfigured}
        />
        <Status
          label="SQLite"
          value={
            health.sqliteOk
              ? health.sqliteSizeMb != null
                ? `ok · ${health.sqliteSizeMb} МБ`
                : "ok"
              : "недоступна"
          }
          ok={health.sqliteOk}
        />
        <Status
          label="Discord bot"
          value={
            !health.discordConfigured
              ? "не задан"
              : health.discordLive === true
                ? "live"
                : health.discordLive === false
                  ? health.discordLiveError
                    ? `down · ${health.discordLiveError}`
                    : "down"
                  : "токен задан"
          }
          ok={
            !health.discordConfigured
              ? false
              : health.discordLive == null
                ? true
                : health.discordLive
          }
        />
        <Status
          label="Telegram bot"
          value={
            !health.telegramConfigured
              ? "не задан"
              : health.telegramLive === true
                ? "live"
                : health.telegramLive === false
                  ? health.telegramLiveError
                    ? `down · ${health.telegramLiveError}`
                    : "down"
                  : "токен задан"
          }
          ok={
            !health.telegramConfigured
              ? false
              : health.telegramLive == null
                ? true
                : health.telegramLive
          }
        />
        <Status
          label="Rate-limit store"
          value={
            health.rateLimitBackend === "redis"
              ? "redis"
              : health.rateLimitBackend === "memory"
                ? "memory"
                : "недоступен"
          }
          ok={health.rateLimitBackendOk}
        />
        <Status
          label="Resolve p95 (24 ч)"
          value={health.resolveP95Ms != null ? `${health.resolveP95Ms} мс` : "—"}
          ok={health.resolveP95Ms != null ? health.resolveP95Ms < 4000 : null}
        />
        <Status
          label="Resolve 502 (24 ч)"
          value={String(health.resolve502Count)}
          ok={health.resolve502Count === 0}
        />
        <Status
          label="Gateway 502 всего"
          value={String(health.gateway502Total)}
          ok={health.gateway502Total === 0}
        />
        <Status
          label="Попадания в snapshot"
          value={
            health.snapshotHitRate != null ? `${health.snapshotHitRate}%` : "—"
          }
          ok={health.snapshotHitRate != null ? health.snapshotHitRate >= 50 : null}
        />
      </div>
      <AdminCachePanel />
      <AdminDbPanel />
      <AdminMegaPanel />
    </div>
  );
}
