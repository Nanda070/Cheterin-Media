"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/lib/auth/logout";
import { UserAvatar } from "@/components/user-avatar";

export function UserMenu({
  username,
  avatarUrl,
  isAdmin,
  canViewAdult,
}: {
  username: string;
  avatarUrl?: string | null;
  isAdmin?: boolean;
  canViewAdult?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-[#080808] transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Меню аккаунта"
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
          <MenuLink href={`/u/${username}`} onClick={() => setOpen(false)}>
            Профиль
          </MenuLink>
          <MenuLink href="/settings" onClick={() => setOpen(false)}>
            Настройки
          </MenuLink>
          <MenuLink href="/list" onClick={() => setOpen(false)}>
            Списки
          </MenuLink>
          {canViewAdult ? (
            <MenuLink href="/hentai" onClick={() => setOpen(false)}>
              18+ каталог
            </MenuLink>
          ) : null}
          {isAdmin ? (
            <MenuLink href="/admin" onClick={() => setOpen(false)}>
              Админ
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
  onClick,
}: {
  href: string;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClick}
      className="block px-3.5 py-2.5 text-sm text-[var(--muted-2)] transition hover:bg-white/[.04] hover:text-white"
    >
      {children}
    </Link>
  );
}
