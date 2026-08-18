"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { logoutAction } from "@/lib/auth/logout";
import { UserAvatar } from "@/components/user-avatar";
import {
  clearNavPending,
  getNavPending,
  startNavPending,
  subscribeNavPending,
} from "@/lib/nav-pending";

export function UserMenu({
  username,
  avatarUrl,
  isAdmin,
  isModerator,
  canViewAdult,
}: {
  username: string;
  avatarUrl?: string | null;
  isAdmin?: boolean;
  isModerator?: boolean;
  canViewAdult?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const navPending = useSyncExternalStore(
    subscribeNavPending,
    getNavPending,
    () => false,
  );

  useEffect(() => {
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
  }, []);

  function go(href: string) {
    startNavPending();
    setOpen(false);
    // Same-route clicks won't change pathname; drop chrome after a short beat.
    try {
      const next = new URL(href, window.location.origin);
      if (
        next.pathname === window.location.pathname &&
        next.search === window.location.search
      ) {
        window.setTimeout(clearNavPending, 280);
      }
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-[#080808] transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
          navPending ? "opacity-70 ring-2 ring-[var(--accent)]/50" : ""
        }`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Меню аккаунта"
        aria-busy={navPending || undefined}
      >
        <UserAvatar username={username} avatarUrl={avatarUrl} size="sm" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-[80] max-h-[min(70vh,24rem)] min-w-[200px] max-w-[min(92vw,16rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--card-border)] bg-[#121212]/98 py-1.5 shadow-xl backdrop-blur-xl [-webkit-overflow-scrolling:touch]"
        >
          <div className="border-b border-white/[.06] px-3.5 py-2.5">
            <p className="text-sm font-semibold">@{username}</p>
            <p className="text-xs text-[var(--muted)]">Личный кабинет</p>
          </div>
          <MenuLink href={`/u/${username}`} onNavigate={() => go(`/u/${username}`)}>
            Профиль
          </MenuLink>
          <MenuLink href="/settings" onNavigate={() => go("/settings")}>
            Настройки
          </MenuLink>
          <MenuLink href="/list" onNavigate={() => go("/list")}>
            Списки
          </MenuLink>
          <MenuLink href="/list?status=history" onNavigate={() => go("/list?status=history")}>
            История просмотров
          </MenuLink>
          {canViewAdult ? (
            <MenuLink href="/hentai" onNavigate={() => go("/hentai")}>
              18+ каталог
            </MenuLink>
          ) : null}
          {isAdmin ? (
            <MenuLink href="/admin" onNavigate={() => go("/admin")}>
              Админ
            </MenuLink>
          ) : isModerator ? (
            <MenuLink href="/admin/moderation" onNavigate={() => go("/admin/moderation")}>
              Модерация
            </MenuLink>
          ) : null}
          <form action={logoutAction} className="border-t border-white/[.06] pt-1">
            <button
              type="submit"
              role="menuitem"
              className="block w-full px-3.5 py-2.5 text-left text-sm text-[var(--muted)] transition hover:bg-white/[.04] hover:text-[var(--accent)]"
            >
              Выйти
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({
  href,
  children,
  onNavigate,
}: {
  href: string;
  children: React.ReactNode;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      prefetch
      onClick={onNavigate}
      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm text-[var(--muted-2)] transition hover:bg-white/[.04] hover:text-white"
    >
      <span>{children}</span>
      <MenuLinkPendingHint />
    </Link>
  );
}

function MenuLinkPendingHint() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)] ${
        pending ? "animate-pulse opacity-90" : "opacity-0"
      }`}
    />
  );
}
