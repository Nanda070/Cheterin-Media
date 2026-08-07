"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function MobileTabbar({
  shortsEnabled = true,
  threadsEnabled = true,
}: {
  shortsEnabled?: boolean;
  threadsEnabled?: boolean;
}) {
  const pathname = usePathname();

  const tabs: { href: string; label: string }[] = [
    { href: "/", label: "Главная" },
    { href: "/catalog", label: "Каталог" },
    { href: "/schedule", label: "Расписание" },
  ];
  if (shortsEnabled) tabs.push({ href: "/shorts", label: "Шортс" });
  if (threadsEnabled) tabs.push({ href: "/threads", label: "Чредs" });
  tabs.push({ href: "/settings", label: "Кабинет" });

  return (
    <nav className="mobile-tabbar">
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
            className={`mobile-tab ${active ? "active" : ""}`}
          >
            <span className="text-base leading-none">●</span>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
