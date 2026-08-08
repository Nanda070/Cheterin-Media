"use client";

import Link from "next/link";
import { useState } from "react";

type Notif = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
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

      {items.length === 0 ? (
        <p className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          Уведомлений пока нет. Добавьте тайтлы в «Смотрю» — и мы сообщим о новых сериях.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => {
            const inner = (
              <>
                <p className="font-medium">{n.title}</p>
                {n.body ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">{n.body}</p>
                ) : null}
                <p className="mt-2 text-xs text-[var(--muted)]">
                  {formatWhen(n.createdAt)}
                </p>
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
