"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminCommentReport } from "@/lib/admin/types";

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

export function AdminModerationPanel({
  initialReports,
}: {
  initialReports: AdminCommentReport[];
}) {
  const [reports, setReports] = useState(initialReports);
  const [filter, setFilter] = useState<"open" | "dismissed" | "all">("open");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (status: typeof filter) => {
    setError(null);
    const q = status === "all" ? "all" : status;
    const res = await fetch(`/api/admin/reports?status=${q}`);
    if (!res.ok) {
      setError("Не удалось загрузить жалобы");
      return;
    }
    const data = (await res.json()) as { reports: AdminCommentReport[] };
    setReports(data.reports || []);
  }, []);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  async function act(reportId: string, action: "dismiss" | "delete_comment") {
    setBusyId(reportId);
    setError(null);
    try {
      const res = await fetch("/api/admin/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, action }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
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
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                      <span>{formatDate(r.createdAt)}</span>
                      <span>·</span>
                      <span>
                        от @{r.reporterUsername} → @{r.commentAuthor}
                      </span>
                      {r.status === "dismissed" ? (
                        <span className="rounded-md bg-white/[.06] px-1.5 py-0.5 text-[var(--muted)]">
                          отклонено
                        </span>
                      ) : (
                        <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[var(--accent)]">
                          открыто
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[var(--muted-2)]">{r.commentBody}</p>
                    {r.reason ? (
                      <p className="text-xs text-[var(--muted)]">Причина: {r.reason}</p>
                    ) : null}
                    <p className="text-xs text-[var(--muted)]">
                      anime id {r.shikimoriId}
                    </p>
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
                        onClick={() => void act(r.id, "delete_comment")}
                      >
                        Удалить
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
