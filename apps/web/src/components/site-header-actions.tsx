"use client";

import Link from "next/link";
import { NotificationsBell } from "@/components/notifications-bell";
import { UserMenu } from "@/components/user-menu";

export function SiteHeaderActions({
  user,
  shortsEnabled = true,
  threadsEnabled = true,
}: {
  user: {
    username: string;
    avatarUrl?: string | null;
    isAdmin?: boolean;
    isModerator?: boolean;
    canViewAdult?: boolean;
  } | null;
  shortsEnabled?: boolean;
  threadsEnabled?: boolean;
}) {
  return (
    <>
      {user ? <NotificationsBell /> : null}
      {shortsEnabled ? (
        <Link href="/shorts" className="icon-btn" title="Шортс" aria-label="Шортс">
          <ShortsIcon />
        </Link>
      ) : null}
      {threadsEnabled ? (
        <Link href="/threads" className="icon-btn" title="Чредс" aria-label="Чредс">
          <ThreadsIcon />
        </Link>
      ) : null}
      <Link href="/schedule" className="icon-btn" title="Расписание" aria-label="Расписание">
        <CalendarIcon />
      </Link>
      <Link href="/catalog" className="icon-btn" title="Каталог" aria-label="Каталог">
        <LibraryIcon />
      </Link>
      <Link href="/top" className="icon-btn" title="Топ" aria-label="Топ">
        <StarIcon />
      </Link>
      {user ? (
        <>
          <Link href="/list" className="btn btn-ghost px-3 py-2 text-sm">
            Список
          </Link>
          <UserMenu
            username={user.username}
            avatarUrl={user.avatarUrl}
            isAdmin={user.isAdmin}
            isModerator={user.isModerator}
            canViewAdult={user.canViewAdult}
          />
        </>
      ) : (
        <>
          <Link href="/login" className="btn btn-ghost px-4 py-2 text-sm">
            Войти
          </Link>
          <Link href="/register" className="btn btn-primary px-4 py-2 text-sm">
            Регистрация
          </Link>
        </>
      )}
    </>
  );
}

function ShortsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <rect x="7" y="2" width="10" height="20" rx="3" stroke="currentColor" strokeWidth="2" />
      <path d="M10 9l5 3-5 3V9z" fill="currentColor" />
    </svg>
  );
}

function ThreadsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path
        d="M5 6h14M5 12h14M5 18h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path d="M4 5h5v14H4zM10 5h5v14h-5zM16 7l4 1.2v11.2L16 18V7z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path
        d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.8 6.6 19.8l1-6.1L3.2 9.4l6.1-.9L12 3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
