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

type TemplateRow = { id: string; title: string; body: string };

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
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [filter, setFilter] = useState<"all" | (typeof STATUSES)[number]>("open");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkNote, setBulkNote] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tplTitle, setTplTitle] = useState("");
  const [tplBody, setTplBody] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [tRes, tplRes] = await Promise.all([
        fetch("/api/admin/tickets"),
        fetch("/api/admin/ticket-templates"),
      ]);
      const data = (await tRes.json()) as { tickets?: TicketRow[]; error?: string };
      if (!tRes.ok) throw new Error(data.error || "Ошибка загрузки");
      setTickets(data.tickets || []);
      if (tplRes.ok) {
        const tpl = (await tplRes.json()) as { templates?: TemplateRow[] };
        setTemplates(tpl.templates || []);
      }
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

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function setStatus(id: string, status: string, adminNote?: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/admin/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, adminNote }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Не удалось обновить");
      setTickets((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status,
                adminNote: adminNote ?? t.adminNote,
                updatedAt: new Date().toISOString(),
              }
            : t,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  }

  async function bulkClose() {
    const ids = [...selected];
    if (!ids.length) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids,
          status: "closed",
          adminNote: bulkNote.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("bulk_failed");
      setBulkNote("");
      setSelected(new Set());
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBulkBusy(false);
    }
  }

  async function saveTemplate() {
    if (!tplTitle.trim() || !tplBody.trim()) return;
    const res = await fetch("/api/admin/ticket-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: tplTitle, body: tplBody }),
    });
    if (res.ok) {
      setTplTitle("");
      setTplBody("");
      await load();
    }
  }

  async function deleteTemplate(id: string) {
    await fetch(`/api/admin/ticket-templates?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await load();
  }

  const visible =
    filter === "all" ? tickets : tickets.filter((t) => t.status === filter);

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-white/[.06] bg-white/[.02] p-4">
        <p className="text-sm font-semibold text-[var(--muted-2)]">Шаблоны ответов</p>
        <ul className="mt-2 space-y-1 text-sm">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="text-[var(--accent)] hover:underline"
                onClick={() => setBulkNote(t.body)}
              >
                {t.title}
              </button>
              <button
                type="button"
                className="text-xs text-[var(--danger)]"
                onClick={() => void deleteTemplate(t.id)}
              >
                удалить
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input
            className="input text-sm"
            placeholder="Название шаблона"
            value={tplTitle}
            onChange={(e) => setTplTitle(e.target.value)}
          />
          <input
            className="input text-sm"
            placeholder="Текст ответа"
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-ghost mt-2 text-xs"
          onClick={() => void saveTemplate()}
        >
          Сохранить шаблон
        </button>
      </div>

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

      {selected.size > 0 ? (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-white/[.08] p-3">
          <label className="block min-w-[12rem] flex-1 space-y-1 text-sm">
            <span className="text-[var(--muted)]">Ответ / причина</span>
            <textarea
              className="input min-h-16 text-sm"
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary !rounded-lg text-xs"
            disabled={bulkBusy}
            onClick={() => void bulkClose()}
          >
            Закрыть выбранные ({selected.size})
          </button>
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-2 py-3" />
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
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Нет тикетов
                  </td>
                </tr>
              ) : (
                visible.map((t) => (
                  <tr
                    key={t.id}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-2 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(t.id)}
                        onChange={() => toggle(t.id)}
                        aria-label="Выбрать"
                      />
                    </td>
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
                      <textarea
                        className="input mt-2 min-h-12 w-full text-xs"
                        placeholder="Заметка админа…"
                        value={notes[t.id] ?? t.adminNote ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                      />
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
                            onClick={() =>
                              void setStatus(
                                t.id,
                                s,
                                notes[t.id] ?? t.adminNote ?? undefined,
                              )
                            }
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
