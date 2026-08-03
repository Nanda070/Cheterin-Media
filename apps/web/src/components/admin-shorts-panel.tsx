"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { AdminShortReport, AdminShortRow } from "@/lib/admin/types";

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

export function AdminShortsPanel({
  initialItems,
  initialReports,
}: {
  initialItems: AdminShortRow[];
  initialReports: AdminShortReport[];
}) {
  const [items, setItems] = useState(initialItems);
  const [reports, setReports] = useState(initialReports);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bindId, setBindId] = useState("");
  const [bindSid, setBindSid] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (r) =>
        r.publicId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.externalId.toLowerCase().includes(q) ||
        (r.animeTitle || "").toLowerCase().includes(q) ||
        (r.channelTitle || "").toLowerCase().includes(q) ||
        String(r.shikimoriId || "").includes(q),
    );
  }, [items, query]);

  async function patch(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/admin/shorts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...body }),
      });
      const data = (await res.json()) as { item?: AdminShortRow; error?: string };
      if (!res.ok) {
        setError(data.error || "ошибка");
        return;
      }
      if (data.item) {
        setItems((prev) => prev.map((x) => (x.id === id ? data.item! : x)));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function hardDelete(id: string) {
    if (!confirm("Удалить шорт из базы навсегда?")) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/shorts?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("delete_failed");
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== id));
      setReports((prev) => prev.filter((r) => r.shortId !== id));
    } finally {
      setBusyId(null);
    }
  }

  async function resolveReport(shortId: string, reportId: string) {
    await patch(shortId, { action: "resolve_report", resolveReportId: reportId });
    setReports((prev) => prev.filter((r) => r.id !== reportId));
  }

  return (
    <div className="mt-6 space-y-8">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      {reports.length ? (
        <section>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
            Открытые жалобы
          </h2>
          <ul className="mt-3 space-y-2">
            {reports.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.06] bg-white/[.02] px-3 py-2 text-sm"
              >
                <div>
                  <Link
                    href={`/shorts/${r.publicId}`}
                    className="font-mono text-[var(--accent)] hover:underline"
                  >
                    {r.publicId}
                  </Link>
                  <p className="text-xs text-[var(--muted)]">
                    {formatDate(r.createdAt)}
                    {r.reason ? ` · ${r.reason}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  onClick={() => void resolveReport(r.shortId, r.id)}
                >
                  Закрыть
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
            Все шортсы ({filtered.length})
          </h2>
          <input
            className="input max-w-xs text-sm"
            placeholder="Поиск: ID, title, anime…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <ul className="mt-4 space-y-3">
          {filtered.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-white/[.06] bg-white/[.02] p-3"
            >
              <div className="flex gap-3">
                {item.thumbUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.thumbUrl}
                    alt=""
                    className="h-20 w-14 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <div className="h-20 w-14 shrink-0 rounded-lg bg-white/[.06]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/shorts/${item.publicId}`}
                      className="font-mono text-sm text-[var(--accent)] hover:underline"
                    >
                      {item.publicId}
                    </Link>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        item.status === "published"
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "bg-white/[.06] text-[var(--muted)]"
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.openReports > 0 ? (
                      <span className="text-xs text-[var(--danger)]">
                        жалоб: {item.openReports}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm font-medium text-[var(--fg)]">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {formatDate(item.publishedAt)}
                    {item.channelTitle ? ` · ${item.channelTitle}` : ""}
                    {item.durationSec != null ? ` · ${item.durationSec}с` : ""}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Привязка:{" "}
                    {item.animeSlug && item.animeTitle ? (
                      <Link href={`/anime/${item.animeSlug}`} className="text-[var(--accent)]">
                        {item.animeTitle}
                        {item.matchScore != null ? ` (${item.matchScore})` : ""}
                      </Link>
                    ) : (
                      "нет"
                    )}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {item.status === "published" ? (
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    disabled={busyId === item.id}
                    onClick={() => void patch(item.id, { action: "disable" })}
                  >
                    Отключить
                  </button>
                ) : item.status === "disabled" ? (
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    disabled={busyId === item.id}
                    onClick={() => void patch(item.id, { action: "enable" })}
                  >
                    Включить
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  disabled={busyId === item.id}
                  onClick={() => void patch(item.id, { action: "delete" })}
                >
                  Скрыть (deleted)
                </button>
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  disabled={busyId === item.id}
                  onClick={() => void hardDelete(item.id)}
                >
                  Удалить из БД
                </button>
                {item.shikimoriId ? (
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    disabled={busyId === item.id}
                    onClick={() => void patch(item.id, { action: "clear_bind" })}
                  >
                    Сбросить привязку
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost text-xs"
                  onClick={() => {
                    setBindId(item.id);
                    setBindSid(item.shikimoriId ? String(item.shikimoriId) : "");
                  }}
                >
                  Привязать ID
                </button>
              </div>

              {bindId === item.id ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    className="input w-36 text-sm"
                    placeholder="shikimori id"
                    value={bindSid}
                    onChange={(e) => setBindSid(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary text-xs"
                    disabled={busyId === item.id}
                    onClick={() =>
                      void patch(item.id, {
                        action: "bind",
                        shikimoriId: Number(bindSid),
                      }).then(() => setBindId(""))
                    }
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost text-xs"
                    onClick={() => setBindId("")}
                  >
                    Отмена
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
