"use client";

import Link from "next/link";
import { NotificationsBell } from "@/components/notifications-bell";
import { UserMenu } from "@/components/user-menu";

export function SiteHeaderActions({
  user,
  threadsEnabled = true,
}: {
  user: {
    username: string;
    avatarUrl?: string | null;
    isAdmin?: boolean;
    isModerator?: boolean;
    browserEpisodeNotifications?: boolean;
  } | null;
  threadsEnabled?: boolean;
}) {
  return (
    <>
      {user ? (
        <NotificationsBell browserAlertsEnabled={Boolean(user.browserEpisodeNotifications)} />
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
      <Link href="/downloads" className="icon-btn" title="Скачать" aria-label="Скачать">
        <DownloadIcon />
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

function DownloadIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path
        d="M12 3v12m0 0 4-4m-4 4-4-4M5 19h14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

