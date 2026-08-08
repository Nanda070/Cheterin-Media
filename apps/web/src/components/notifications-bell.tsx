"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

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
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?limit=12");
      if (res.status === 401) return;
      if (!res.ok) return;
      const data = (await res.json()) as { items?: Notif[]; unread?: number };
      setItems(data.items || []);
      setUnread(Number(data.unread) || 0);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  async function markRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", id }),
    });
    await load();
  }

  async function markAll() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read_all" }),
    });
    await load();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="icon-btn relative"
        title="Уведомления"
        aria-label="Уведомления"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          void load();
        }}
      >
        <BellIcon />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-[calc(100%+0.4rem)] z-[80] w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-white/[.08] bg-[#121212] shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-white/[.06] px-3 py-2.5">
            <p className="text-sm font-semibold">Уведомления</p>
            <div className="flex items-center gap-2">
              {unread > 0 ? (
                <button
                  type="button"
                  className="text-xs text-[var(--accent)] hover:underline"
                  onClick={() => void markAll()}
                >
                  Прочитать все
                </button>
              ) : null}
              <Link
                href="/notifications"
                className="text-xs text-[var(--muted)] hover:text-white"
                onClick={() => setOpen(false)}
              >
                Все
              </Link>
            </div>
          </div>
          <ul className="max-h-[22rem] overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                Пока тихо. Новые серии из ваших списков появятся здесь.
              </li>
            ) : (
              items.map((n) => (
                <li key={n.id} className="border-b border-white/[.04] last:border-0">
                  {n.href ? (
                    <Link
                      href={n.href}
                      className={`block px-3 py-2.5 transition hover:bg-white/[.04] ${
                        n.readAt ? "opacity-70" : ""
                      }`}
                      onClick={() => {
                        if (!n.readAt) void markRead(n.id);
                        setOpen(false);
                      }}
                    >
                      <NotifBody n={n} />
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={`block w-full px-3 py-2.5 text-left transition hover:bg-white/[.04] ${
                        n.readAt ? "opacity-70" : ""
                      }`}
                      onClick={() => {
                        if (!n.readAt) void markRead(n.id);
                      }}
                    >
                      <NotifBody n={n} />
                    </button>
                  )}
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function NotifBody({ n }: { n: Notif }) {
  return (
    <>
      <p className="text-sm font-medium leading-snug">{n.title}</p>
      {n.body ? (
        <p className="mt-0.5 text-xs text-[var(--muted)]">{n.body}</p>
      ) : null}
      <p className="mt-1 text-[10px] text-[var(--muted)]">{formatWhen(n.createdAt)}</p>
    </>
  );
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 9a6 6 0 1112 0c0 3.5 1.5 5 2 6H4c.5-1 2-2.5 2-6z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M10 19a2 2 0 004 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
