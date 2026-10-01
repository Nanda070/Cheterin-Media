"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { logoutAction } from "@/lib/auth/logout";
import { defaultTvAuthNext } from "@/lib/auth/safe-next";
import { tvHomeHref, tvLoginHref, tvSearchHref } from "@/lib/tv/links";

export function TvShell({
  children,
  title,
  loggedIn = false,
}: {
  children: React.ReactNode;
  title?: string;
  loggedIn?: boolean;
}) {
  const pathname = usePathname();
  const isHome = pathname === "/tv" || pathname === "/tv/";
  const onSearch = pathname.startsWith("/tv/search");
  const onLogin = pathname.startsWith("/tv/login");

  useEffect(() => {
    document.body.dataset.tv = "1";
    return () => {
      delete document.body.dataset.tv;
    };
  }, []);

  return (
    <div className="tv-shell min-h-screen w-full max-w-none bg-[var(--background)] text-[var(--foreground)]">
      <header className="sticky top-0 z-40 w-full border-b border-[var(--card-border)] bg-[var(--background)]/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-[1600px] items-center gap-6 px-8 py-5">
          <Link
            href={tvHomeHref()}
            className="tv-nav-btn font-logo text-2xl font-extrabold tracking-tight text-white focus-visible:outline-none"
            data-tv-focus
          >
            Chet<span className="text-[var(--accent)]">Media</span>
            <span className="ml-2 text-sm font-semibold text-[var(--muted)]">TV</span>
          </Link>
          {title ? (
            <p className="truncate text-lg text-[var(--muted-2)]">{title}</p>
          ) : null}
          <nav className="ml-auto flex items-center gap-3" aria-label="TV навигация">
            {!isHome ? (
              <Link
                href={tvHomeHref()}
                className="tv-nav-btn btn btn-ghost px-5 py-3 text-base"
                data-tv-focus
              >
                Каталог
              </Link>
            ) : null}
            {!onSearch ? (
              <Link
                href={tvSearchHref()}
                className="tv-nav-btn btn btn-ghost px-5 py-3 text-base"
                data-tv-focus
              >
                Поиск
              </Link>
            ) : null}
            {loggedIn ? (
              <form action={logoutAction}>
                <input type="hidden" name="next" value={defaultTvAuthNext()} />
                <button
                  type="submit"
                  className="tv-nav-btn btn btn-ghost px-5 py-3 text-base"
                  data-tv-focus
                >
                  Выйти
                </button>
              </form>
            ) : !onLogin ? (
              <Link
                href={tvLoginHref(pathname)}
                className="tv-nav-btn btn btn-ghost px-5 py-3 text-base"
                data-tv-focus
              >
                Войти
              </Link>
            ) : null}
          </nav>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[1600px] px-8 py-8">{children}</div>
    </div>
  );
}
