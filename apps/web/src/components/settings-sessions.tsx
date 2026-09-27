"use client";

import { useCallback, useEffect, useState } from "react";
import { logoutAction } from "@/lib/auth/logout";

type SessionRow = {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string | Date;
  lastSeenAt: string | Date | null;
  current: boolean;
};

function formatWhen(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortUa(ua: string | null): string {
  if (!ua) return "Неизвестное устройство";
  const s = ua.slice(0, 96);
  if (/Mobile|Android|iPhone/i.test(ua)) return `Мобильный · ${s}`;
  if (/Windows|Macintosh|Linux/i.test(ua)) return `ПК · ${s}`;
  return s;
}

type Props = {
  onFeedback?: (message: string, error?: boolean) => void;
};

export function SettingsSessions({ onFeedback }: Props) {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/sessions");
      if (!res.ok) {
        onFeedback?.("Не удалось загрузить сессии", true);
        return;
      }
      const data = (await res.json()) as { sessions?: SessionRow[] };
      setRows(data.sessions || []);
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avoid re-fetch loop from inline onFeedback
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

  async function revokeOne(id: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        onFeedback?.("Не удалось завершить сессию", true);
        return;
      }
      onFeedback?.("Сессия завершена");
      await load();
    } catch {
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  async function logoutEverywhere(includeCurrent: boolean) {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/sessions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!res.ok) {
        onFeedback?.(
          includeCurrent ? "Не удалось выйти везде" : "Не удалось выйти на других устройствах",
          true,
        );
        return;
      }
      if (includeCurrent) {
        await logoutAction();
        return;
      }
      onFeedback?.("Вышли на всех устройствах, кроме этого");
      await load();
    } catch {
      // logoutAction redirect may throw; otherwise surface network errors
      if (!includeCurrent) onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-white/[.07] bg-white/[.02] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-sm font-semibold tracking-wide text-[var(--muted-2)]">Устройства</p>
          <p className="text-sm leading-relaxed text-[var(--muted)]">
            Активные сессии входа. Можно завершить чужие или выйти везде.
          </p>
        </div>
        <div className="grid w-full gap-2.5 sm:w-auto sm:min-w-[12rem] sm:grid-cols-1">
          <button
            type="button"
            className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm"
            disabled={busy || loading}
            onClick={() => void logoutEverywhere(false)}
          >
            Выйти везде
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm text-[var(--danger)]"
            disabled={busy || loading}
            onClick={() => void logoutEverywhere(true)}
            title="Завершить и эту сессию"
          >
            Выйти и здесь
          </button>
        </div>
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-[var(--muted)]">Загрузка…</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 text-sm text-[var(--muted)]">Нет активных сессий</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-col gap-3 rounded-xl bg-white/[.03] px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-[var(--muted-2)]">
                  {shortUa(row.userAgent)}
                  {row.current ? (
                    <span className="ml-2 text-xs font-semibold text-[var(--success)]">
                      · текущая
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {row.ip || "IP неизвестен"} · вход {formatWhen(row.createdAt)} · активность{" "}
                  {formatWhen(row.lastSeenAt)}
                </p>
              </div>
              {!row.current ? (
                <button
                  type="button"
                  className="btn btn-ghost shrink-0 !rounded-xl !px-3 !py-2 text-sm"
                  disabled={busy}
                  onClick={() => void revokeOne(row.id)}
                >
                  Завершить
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
