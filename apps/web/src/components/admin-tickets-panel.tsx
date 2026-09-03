"use client";

import { useCallback, useEffect, useState } from "react";

type TicketRow = {
  id: string;
  publicId: string;
  username: string;
  email: string;
  subject: string;
  body: string;
  status: string;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
};

const STATUSES = ["open", "in_progress", "resolved", "closed"] as const;

const STATUS_LABEL: Record<string, string> = {
  open: "Открыт",
  in_progress: "В работе",
  resolved: "Решён",
  closed: "Закрыт",
};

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

export function AdminTicketsPanel() {
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [filter, setFilter] = useState<"all" | (typeof STATUSES)[number]>("open");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/tickets");
      const data = (await res.json()) as { tickets?: TicketRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка загрузки");
      setTickets(data.tickets || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(id: string, status: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/admin/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Не удалось обновить");
      setTickets((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, status, updatedAt: new Date().toISOString() } : t,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  }

  const visible =
    filter === "all" ? tickets : tickets.filter((t) => t.status === filter);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${
              filter === s
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "text-[var(--muted)] hover:bg-white/[.04] hover:text-white"
            }`}
            onClick={() => setFilter(s)}
          >
            {s === "all" ? "Все" : STATUS_LABEL[s] || s}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Когда</th>
                <th className="px-4 py-3 font-medium">Пользователь</th>
                <th className="px-4 py-3 font-medium">Тема</th>
                <th className="px-4 py-3 font-medium">Статус</th>
                <th className="px-4 py-3 font-medium text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[var(--muted)]">
                    Нет тикетов
                  </td>
                </tr>
              ) : (
                visible.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {formatDate(t.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">@{t.username}</p>
                      <p className="text-xs text-[var(--muted)]">{t.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{t.subject}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">
                        {t.body}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-semibold">
                        {STATUS_LABEL[t.status] || t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1">
                        {STATUSES.filter((s) => s !== t.status).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className="btn btn-ghost !rounded-lg !px-2 !py-1 text-xs"
                            disabled={busyId === t.id}
                            onClick={() => void setStatus(t.id, s)}
                          >
                            {STATUS_LABEL[s]}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
