"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/site-dialog";
import type {
  AdminShortReport,
  AdminShortRow,
  AdminShortsSettings,
} from "@/lib/admin/types";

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

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

type ConfirmState =
  | { kind: "hard_delete"; id: string }
  | { kind: "purge_old" }
  | null;

export function AdminShortsPanel({
  initialItems,
  initialReports,
  initialSettings,
}: {
  initialItems: AdminShortRow[];
  initialReports: AdminShortReport[];
  initialSettings: AdminShortsSettings;
}) {
  const [items, setItems] = useState(initialItems);
  const [reports, setReports] = useState(initialReports);
  const [settings, setSettings] = useState(initialSettings);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [opsBusy, setOpsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [bindId, setBindId] = useState("");
  const [bindSid, setBindSid] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  const [editEnabled, setEditEnabled] = useState(initialSettings.crawlEnabled);
  const [editHour, setEditHour] = useState(initialSettings.crawlHourMsk);
  const [editMinute, setEditMinute] = useState(initialSettings.crawlMinuteMsk);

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

  async function refreshList() {
    const res = await fetch("/api/admin/shorts");
    if (!res.ok) return;
    const data = (await res.json()) as {
      items?: AdminShortRow[];
      openReports?: AdminShortReport[];
    };
    if (data.items) setItems(data.items);
    if (data.openReports) setReports(data.openReports);
  }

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

  async function runCrawl() {
    setOpsBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/shorts/crawl", { method: "POST" });
      const data = (await res.json()) as {
        inserted?: number;
        purged?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "crawl_failed");
        return;
      }
      setStatusMsg(
        `Сбор завершён: добавлено ${data.inserted ?? 0}, удалено устаревших ${data.purged ?? 0}`,
      );
      await refreshList();
    } finally {
      setOpsBusy(false);
    }
  }

  async function runPurge() {
    setOpsBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/shorts/purge", { method: "POST" });
      const data = (await res.json()) as {
        deleted?: number;
        ttlDays?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "purge_failed");
        return;
      }
      setStatusMsg(
        `Удалено устаревших (>${data.ttlDays ?? 3} дн.): ${data.deleted ?? 0}`,
      );
      await refreshList();
    } finally {
      setOpsBusy(false);
    }
  }

  async function saveSchedule() {
    setOpsBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/shorts/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crawlEnabled: editEnabled,
          crawlHourMsk: editHour,
          crawlMinuteMsk: editMinute,
        }),
      });
      const data = (await res.json()) as {
        settings?: AdminShortsSettings;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "settings_failed");
        return;
      }
      if (data.settings) {
        setSettings(data.settings);
        setEditEnabled(data.settings.crawlEnabled);
        setEditHour(data.settings.crawlHourMsk);
        setEditMinute(data.settings.crawlMinuteMsk);
      }
      setStatusMsg("Расписание сохранено (МСК)");
    } finally {
      setOpsBusy(false);
    }
  }

  async function resolveReport(shortId: string, reportId: string) {
    await patch(shortId, { action: "resolve_report", resolveReportId: reportId });
    setReports((prev) => prev.filter((r) => r.id !== reportId));
  }

  return (
    <div className="mt-6 space-y-8">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {statusMsg ? <p className="text-sm text-[var(--accent)]">{statusMsg}</p> : null}

      <section className="rounded-2xl border border-white/[.06] bg-white/[.02] p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
          Операции
        </h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Сбор использует YOUTUBE_API_KEY. Устаревшие ролики (&gt;3 дней) удаляются при
          сборе, по cron и при открытии ленты.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary text-xs"
            disabled={opsBusy}
            onClick={() => void runCrawl()}
          >
            Собрать шортсы сейчас
          </button>
          <button
            type="button"
            className="btn btn-ghost text-xs"
            disabled={opsBusy}
            onClick={() => setConfirm({ kind: "purge_old" })}
          >
            Удалить старше 3 дней
          </button>
        </div>

        <div className="mt-5 border-t border-white/[.06] pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Автосбор (МСК)
          </h3>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Текущее:{" "}
            {settings.crawlEnabled
              ? `${pad2(settings.crawlHourMsk)}:${pad2(settings.crawlMinuteMsk)} МСК`
              : "выключен"}
            {settings.lastCrawlDateMsk
              ? ` · последний запуск: ${settings.lastCrawlDateMsk}`
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
              <input
                type="checkbox"
                checked={editEnabled}
                onChange={(e) => setEditEnabled(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Включить расписание
            </label>
            <label className="text-xs text-[var(--muted)]">
              Час
              <input
                type="number"
                min={0}
                max={23}
                className="input mt-1 w-16 text-sm"
                value={editHour}
                onChange={(e) => setEditHour(Number(e.target.value))}
              />
            </label>
            <label className="text-xs text-[var(--muted)]">
              Минута
              <input
                type="number"
                min={0}
                max={59}
                className="input mt-1 w-16 text-sm"
                value={editMinute}
                onChange={(e) => setEditMinute(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary text-xs"
              disabled={opsBusy}
              onClick={() => void saveSchedule()}
            >
              Сохранить
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
            Cron (каждую минуту или 15 мин):{" "}
            <code className="text-[var(--fg)]/80">
              curl -H &quot;Authorization: Bearer $CRON_SECRET&quot;
              http://127.0.0.1:3000/api/shorts/cron
            </code>
          </p>
        </div>
      </section>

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
                  onClick={() => setConfirm({ kind: "hard_delete", id: item.id })}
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

      <ConfirmDialog
        open={confirm?.kind === "hard_delete"}
        title="Удалить шорт?"
        message="Шорт будет удалён из базы навсегда вместе с жалобами."
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const id = confirm?.kind === "hard_delete" ? confirm.id : null;
          setConfirm(null);
          if (id) void hardDelete(id);
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === "purge_old"}
        title="Удалить старые шортсы?"
        message="Будут безвозвратно удалены все ролики старше 3 дней (по дате публикации / создания)."
        confirmLabel="Удалить"
        cancelLabel="Отмена"
        danger
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void runPurge();
        }}
      />
    </div>
  );
}
