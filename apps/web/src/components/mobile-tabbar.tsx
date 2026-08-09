"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { clearNavPending, startNavPending } from "@/lib/nav-pending";

type Tab = {
  href: string;
  label: string;
  icon: ReactNode;
};

/** Cap at 5: Home + Catalog + Cabinet are fixed; fill remaining slots by priority. */
function buildTabs(shortsEnabled: boolean, threadsEnabled: boolean): Tab[] {
  const mid: Tab[] = [];
  if (shortsEnabled) {
    mid.push({ href: "/shorts", label: "Шортс", icon: <ShortsIcon /> });
  }
  if (threadsEnabled) {
    mid.push({ href: "/threads", label: "Чредс", icon: <ThreadsIcon /> });
  }
  // Prefer Schedule when a slot remains (e.g. one/both feature flags off).
  if (mid.length < 2) {
    mid.push({ href: "/schedule", label: "Расписание", icon: <CalendarIcon /> });
  }

  return [
    { href: "/", label: "Главная", icon: <HomeIcon /> },
    { href: "/catalog", label: "Каталог", icon: <LibraryIcon /> },
    ...mid.slice(0, 2),
    { href: "/settings", label: "Кабинет", icon: <CabinetIcon /> },
  ];
}

function onTabNavigate(href: string) {
  startNavPending();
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

export function MobileTabbar({
  shortsEnabled = true,
  threadsEnabled = true,
}: {
  shortsEnabled?: boolean;
  threadsEnabled?: boolean;
}) {
  const pathname = usePathname();
  const tabs = buildTabs(shortsEnabled, threadsEnabled);

  return (
    <nav className="mobile-tabbar" aria-label="Основная навигация">
      {tabs.map((tab) => {
        const active =
          tab.href === "/"
            ? pathname === "/"
            : pathname.startsWith(tab.href) ||
              (tab.href === "/settings" &&
                (pathname.startsWith("/list") || pathname.startsWith("/u/")));
        return (
          <Link
            key={tab.href}
            href={tab.href}
            prefetch
            onClick={() => onTabNavigate(tab.href)}
            className={`mobile-tab ${active ? "active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <span className="mobile-tab-icon" aria-hidden>
              {tab.icon}
              <TabPendingDot />
            </span>
            <span className="mobile-tab-label">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function TabPendingDot() {
  const { pending } = useLinkStatus();
  return (
    <span
      className={`mobile-tab-pending ${pending ? "is-pending" : ""}`}
      aria-hidden
    />
  );
}

function HomeIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path
        d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LibraryIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path
        d="M4 5h5v14H4zM10 5h5v14h-5zM16 7l4 1.2v11.2L16 18V7z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
      <path
        d="M3 10h18M8 3v4M16 3v4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ShortsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="7" y="2" width="10" height="20" rx="3" stroke="currentColor" strokeWidth="2" />
      <path d="M10 9l5 3-5 3V9z" fill="currentColor" />
    </svg>
  );
}

function ThreadsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path
        d="M5 6h14M5 12h14M5 18h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CabinetIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M5 19.5c1.8-3.2 4.2-4.8 7-4.8s5.2 1.6 7 4.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
