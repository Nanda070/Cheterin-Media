"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs: { href: string; label: string }[] = [
  { href: "/", label: "Главная" },
  { href: "/catalog", label: "Каталог" },
  { href: "/schedule", label: "Расписание" },
  { href: "/settings", label: "Кабинет" },
];

export function MobileTabbar() {
  const pathname = usePathname();

  return (
    <nav className="mobile-tabbar">
      {tabs.map((tab) => {
        const active =
          tab.href === "/"
            ? pathname === "/"
            : pathname.startsWith(tab.href) ||
              (tab.href === "/settings" && (pathname.startsWith("/list") || pathname.startsWith("/u/")));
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
