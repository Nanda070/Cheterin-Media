"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { AdminUnifiedReport } from "@/lib/admin/types";

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

const TYPE_LABEL: Record<string, string> = {
  comment: "Комментарий",
  thread: "Чредс",
};

export function AdminModerationPanel({
  initialReports = [],
}: {
  initialReports?: AdminUnifiedReport[];
}) {
  const [reports, setReports] = useState(initialReports);
  const [filter, setFilter] = useState<"open" | "dismissed" | "resolved" | "all">(
    "open",
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkReason, setBulkReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async (status: typeof filter) => {
    setError(null);
    const q = status === "all" ? "all" : status;
    const res = await fetch(`/api/admin/reports?status=${q}`);
    if (!res.ok) {
      setError("Не удалось загрузить жалобы");
      return;
    }
    const data = (await res.json()) as { reports: AdminUnifiedReport[] };
    setReports(data.reports || []);
    setSelected(new Set());
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load(filter);
    });
    return () => {
      cancelled = true;
    };
  }, [filter, load]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulkClose(action: "dismiss" | "resolve") {
    const ids = [...selected];
    if (!ids.length) return;
    setBulkBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action, reason: bulkReason.trim() || undefined }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка");
      setBulkReason("");
      await load(filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBulkBusy(false);
    }
  }

  async function act(
    reportId: string,
    action: "dismiss" | "resolve" | "hide_content" | "delete_comment",
  ) {
    setBusyId(reportId);
    setError(null);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Ошибка");
      }
      await load(filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-1">
          {(
            [
              ["open", "Открытые"],
              ["dismissed", "Отклонённые"],
              ["resolved", "Решено"],
              ["all", "Все"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`rounded-lg px-3 py-1.5 text-sm transition ${
                filter === key
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                  : "text-[var(--muted)] hover:text-[var(--fg)]"
              }`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-sm text-[var(--muted)]">{reports.length} жалоб</p>
      </div>

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      {filter === "open" && selected.size > 0 ? (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-white/[.08] bg-white/[.02] p-3">
          <label className="block min-w-[12rem] flex-1 space-y-1 text-sm">
            <span className="text-[var(--muted)]">Причина (опционально)</span>
            <input
              className="input"
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
              placeholder="Комментарий модератора…"
            />
          </label>
          <button
            type="button"
            className="btn btn-primary !rounded-lg !px-3 !py-1.5 text-xs"
            disabled={bulkBusy}
            onClick={() => void bulkClose("resolve")}
          >
            Закрыть выбранные ({selected.size})
          </button>
          <button
            type="button"
            className="btn btn-ghost !rounded-lg !px-3 !py-1.5 text-xs"
            disabled={bulkBusy}
            onClick={() => void bulkClose("dismiss")}
          >
            Отклонить выбранные
          </button>
        </div>
      ) : null}

      {reports.length === 0 ? (
        <p className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-8 text-center text-sm text-[var(--muted)]">
          Жалоб нет.
        </p>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => {
            const busy = busyId === r.id;
            return (
              <li
                key={r.id}
                className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {r.status === "open" ? (
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                      aria-label="Выбрать"
                    />
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                      <span>{formatDate(r.createdAt)}</span>
                      <span>·</span>
                      <span>{TYPE_LABEL[r.targetType] || r.targetType}</span>
                      {r.reporterUsername ? (
                        <>
                          <span>·</span>
                          <span>от @{r.reporterUsername}</span>
                        </>
                      ) : null}
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          r.status === "open"
                            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                            : "bg-white/[.06] text-[var(--muted)]"
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--muted-2)]">{r.preview}</p>
                    <p className="text-xs text-[var(--muted)]">
                      Причина: {r.reasonLabel}
                      {r.details ? ` — ${r.details}` : ""}
                    </p>
                    {r.href ? (
                      <Link
                        href={r.href}
                        className="text-xs text-[var(--accent)] hover:underline"
                      >
                        Открыть контент
                      </Link>
                    ) : null}
                  </div>
                  {r.status === "open" ? (
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <button
                        type="button"
                        className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
                        disabled={busy}
                        onClick={() => void act(r.id, "dismiss")}
                      >
                        Отклонить
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs text-[var(--danger)]"
                        disabled={busy}
                        onClick={() => void act(r.id, "hide_content")}
                      >
                        Скрыть
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
