"use client";

import Link from "next/link";
import { useState } from "react";

type Notif = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  channel?: string | null;
  priority?: number | null;
  readAt: string | null;
  createdAt: string;
};

const CHANNEL_LABEL: Record<string, string> = {
  inapp: "Сайт",
  telegram: "Telegram",
  discord: "Discord",
  browser: "Браузер",
};

const PRIORITY_LABEL: Record<number, string> = {
  0: "обычный",
  1: "высокий",
  2: "срочный",
};

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function NotificationsClient({ initialItems }: { initialItems: Notif[] }) {
  const [items, setItems] = useState(initialItems);
  const [filter, setFilter] = useState<string>("all");

  async function markAll() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read_all" }),
    });
    setItems((prev) =>
      prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })),
    );
  }

  async function markOne(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", id }),
    });
    setItems((prev) =>
      prev.map((n) =>
        n.id === id ? { ...n, readAt: n.readAt || new Date().toISOString() } : n,
      ),
    );
  }

  const unread = items.filter((n) => !n.readAt).length;
  const visible =
    filter === "all"
      ? items
      : filter === "unread"
        ? items.filter((n) => !n.readAt)
        : items.filter((n) => (n.channel || "inapp") === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--muted)]">
          {items.length} · непрочитанных: {unread}
        </p>
        {unread > 0 ? (
          <button
            type="button"
            className="text-sm text-[var(--accent)] hover:underline"
            onClick={() => void markAll()}
          >
            Отметить все прочитанными
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ["all", "Все"],
            ["unread", "Непрочитанные"],
            ["inapp", "Сайт"],
            ["telegram", "TG"],
            ["discord", "Discord"],
            ["browser", "Браузер"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-full border px-3 py-1 ${
              filter === id
                ? "border-[var(--accent)] text-[var(--accent)]"
                : "border-white/10 text-[var(--muted)]"
            }`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          Уведомлений пока нет. Добавьте тайтлы в «Смотрю» — и мы сообщим о новых сериях.
        </p>
      ) : (
        <ul className="space-y-2">
          {visible.map((n) => {
            const ch = CHANNEL_LABEL[n.channel || "inapp"] || n.channel || "Сайт";
            const pr = PRIORITY_LABEL[n.priority ?? 0] || "обычный";
            const inner = (
              <>
                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wide text-[var(--muted)]">
                  <span>{ch}</span>
                  <span>·</span>
                  <span>{pr}</span>
                  {!n.readAt ? (
                    <>
                      <span>·</span>
                      <span className="text-[var(--accent)]">новое</span>
                    </>
                  ) : (
                    <>
                      <span>·</span>
                      <span>прочитано</span>
                    </>
                  )}
                </div>
                <p className="mt-1 font-medium">{n.title}</p>
                {n.body ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">{n.body}</p>
                ) : null}
                <p className="mt-2 text-xs text-[var(--muted)]">{formatWhen(n.createdAt)}</p>
              </>
            );
            return (
              <li
                key={n.id}
                className={`rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 ${
                  n.readAt ? "opacity-70" : ""
                }`}
              >
                {n.href ? (
                  <Link
                    href={n.href}
                    className="block hover:opacity-90"
                    onClick={() => {
                      if (!n.readAt) void markOne(n.id);
                    }}
                  >
                    {inner}
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="block w-full text-left"
                    onClick={() => {
                      if (!n.readAt) void markOne(n.id);
                    }}
                  >
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
