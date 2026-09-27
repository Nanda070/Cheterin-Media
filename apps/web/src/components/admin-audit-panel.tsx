"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type AuditRow = {
  id: string;
  actorUsername: string;
  action: string;
  target: string | null;
  details: string | null;
  createdAt: string;
};

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function AdminAuditPanel() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [actorFilter, setActorFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/admin/ops");
      const data = (await res.json()) as { audit?: AuditRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Ошибка загрузки");
      setRows(data.audit || []);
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

  const filtered = useMemo(() => {
    const q = actorFilter.trim().toLowerCase().replace(/^@/, "");
    if (!q) return rows;
    return rows.filter((r) => r.actorUsername.toLowerCase().includes(q));
  }, [rows, actorFilter]);

  return (
    <section className="space-y-4">
      <label className="block max-w-md space-y-1.5 text-sm">
        <span className="text-[var(--muted)]">Фильтр по актору (@username)</span>
        <input
          className="input"
          type="search"
          placeholder="@username…"
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          autoComplete="off"
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {loading ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Когда</th>
                <th className="px-4 py-3 font-medium">Кто</th>
                <th className="px-4 py-3 font-medium">Действие</th>
                <th className="px-4 py-3 font-medium">Цель</th>
                <th className="px-4 py-3 font-medium">Детали</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[var(--muted)]">
                    Пока пусто
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {formatDate(row.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium">@{row.actorUsername}</td>
                    <td className="px-4 py-3">{row.action}</td>
                    <td className="px-4 py-3 text-[var(--muted-2)]">{row.target || "—"}</td>
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {row.details || "—"}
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
