"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  type DefaultListStatus,
} from "@/lib/lists/defaults";

type CustomList = { id: string; name: string };

const NOTIFY_STATUSES = new Set<DefaultListStatus>(["watching", "planned", "rewatching"]);

type Props = {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
  loggedIn: boolean;
  /** Path to return to after login (e.g. `/anime/foo`). */
  loginNext?: string;
};

type MenuPick =
  | { kind: "status"; status: DefaultListStatus }
  | { kind: "custom"; id: string; name: string };

export function AddToListMenu({
  shikimoriId,
  slug,
  title,
  poster,
  loggedIn,
  loginNext,
}: Props) {
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [customs, setCustoms] = useState<CustomList[]>([]);
  const [status, setStatus] = useState<DefaultListStatus | null>(null);
  const [notify, setNotify] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const loginHref = `/login?next=${encodeURIComponent(loginNext || `/anime/${slug}`)}`;

  const load = useCallback(async () => {
    if (!loggedIn || !shikimoriId) return;
    const [listsRes, catsRes] = await Promise.all([
      fetch("/api/lists"),
      fetch("/api/categories"),
    ]);
    if (listsRes.ok) {
      const data = await listsRes.json();
      const items = (data.items || []) as Array<{
        shikimoriId: number;
        status: string;
        episodeNotifications?: boolean;
      }>;
      const mine = items.find((x) => x.shikimoriId === shikimoriId);
      if (mine && DEFAULT_LIST_STATUSES.includes(mine.status as DefaultListStatus)) {
        setStatus(mine.status as DefaultListStatus);
        setNotify(mine.episodeNotifications !== false);
      } else {
        setStatus(null);
        setNotify(true);
      }
    }
    if (catsRes.ok) {
      const data = await catsRes.json();
      const cats = (data.categories || []) as Array<{ id: string; name: string }>;
      setCustoms(cats.map((c) => ({ id: c.id, name: c.name })));
    }
  }, [loggedIn, shikimoriId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2200);
    return () => window.clearTimeout(t);
  }, [flash]);

  async function pick(value: MenuPick) {
    if (!loggedIn || busy) return;
    setBusy(true);
    try {
      if (value.kind === "status") {
        const res = await fetch("/api/lists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shikimoriId,
            slug,
            title,
            poster,
            status: value.status,
            episodeNotifications: notify,
          }),
        });
        if (!res.ok) {
          setFlash("Не удалось сохранить");
          return;
        }
        setStatus(value.status);
        setFlash(`В списке: ${DEFAULT_LIST_LABELS[value.status]}`);
      } else {
        const res = await fetch("/api/categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            categoryId: value.id,
            shikimoriId,
            slug,
            title,
            poster,
          }),
        });
        if (!res.ok) {
          setFlash("Не удалось сохранить");
          return;
        }
        setFlash(`В списке: ${value.name}`);
      }
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function removeFromList() {
    if (!loggedIn || busy || !status) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/lists?shikimoriId=${shikimoriId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setFlash("Не удалось убрать");
        return;
      }
      setStatus(null);
      setFlash("Убрано из списка");
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function toggleNotify() {
    if (!loggedIn || busy || !status || !NOTIFY_STATUSES.has(status)) return;
    const next = !notify;
    setBusy(true);
    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shikimoriId,
          episodeNotifications: next,
        }),
      });
      if (!res.ok) {
        setFlash("Не удалось сохранить");
        return;
      }
      setNotify(next);
      setFlash(next ? "Уведомления включены" : "Уведомления выключены");
    } finally {
      setBusy(false);
    }
  }

  if (!loggedIn) {
    return (
      <Link href={loginHref} className="btn btn-ghost">
        В список
      </Link>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="btn btn-ghost"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={busy || !shikimoriId}
        onClick={() => setOpen((v) => !v)}
      >
        {status ? DEFAULT_LIST_LABELS[status] : "В список"}
        <span className="ml-1.5 text-[10px] opacity-60" aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          className="absolute left-0 z-50 mt-2 max-h-[min(70vh,22rem)] w-[min(calc(100vw-2rem),18rem)] min-w-[12rem] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--card-border)] bg-[#121212] shadow-[0_16px_40px_rgba(0,0,0,.55)] [-webkit-overflow-scrolling:touch]"
        >
          <p className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Статусы
          </p>
          {DEFAULT_LIST_STATUSES.map((id) => {
            const active = status === id;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`flex min-h-11 w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-white/[.06] ${
                  active ? "text-[var(--accent)]" : "text-[var(--muted-2)]"
                }`}
                onClick={() => void pick({ kind: "status", status: id })}
              >
                {DEFAULT_LIST_LABELS[id]}
                {active ? <span className="text-[10px]">✓</span> : null}
              </button>
            );
          })}

          {status && NOTIFY_STATUSES.has(status) ? (
            <>
              <div className="mx-3 my-1 h-px bg-white/[.06]" />
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={notify}
                className="flex min-h-11 w-full items-center justify-between px-3 py-2.5 text-left text-sm text-[var(--muted-2)] hover:bg-white/[.06]"
                onClick={() => void toggleNotify()}
              >
                <span>Уведомления о сериях</span>
                <span className={notify ? "text-[var(--accent)]" : "text-[var(--muted)]"}>
                  {notify ? "вкл" : "выкл"}
                </span>
              </button>
            </>
          ) : null}

          {status ? (
            <>
              <div className="mx-3 my-1 h-px bg-white/[.06]" />
              <button
                type="button"
                role="menuitem"
                className="flex min-h-11 w-full items-center px-3 py-2.5 text-left text-sm text-red-400 hover:bg-white/[.06]"
                onClick={() => void removeFromList()}
              >
                Убрать из списка
              </button>
            </>
          ) : null}

          <div className="mx-3 my-1 h-px bg-white/[.06]" />

          <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Мои списки
          </p>
          {customs.length ? (
            customs.map((c) => (
              <button
                key={c.id}
                type="button"
                role="menuitem"
                className="flex min-h-11 w-full items-center justify-between px-3 py-2.5 text-left text-sm text-[var(--muted-2)] hover:bg-white/[.06]"
                onClick={() => void pick({ kind: "custom", id: c.id, name: c.name })}
              >
                {c.name}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-xs text-[var(--muted)]">Пока нет своих списков</p>
          )}

          <div className="border-t border-white/[.06] px-3 py-2.5">
            <Link
              href="/settings?tab=lists"
              className="inline-flex min-h-10 items-center text-xs text-[var(--muted)] hover:text-[var(--accent)]"
              onClick={() => setOpen(false)}
            >
              Управление списками
            </Link>
          </div>
        </div>
      ) : null}

      {flash ? (
        <p className="absolute left-0 top-full mt-1 max-w-[min(90vw,16rem)] truncate text-xs text-[var(--accent)]">
          {flash}
        </p>
      ) : null}
    </div>
  );
}
