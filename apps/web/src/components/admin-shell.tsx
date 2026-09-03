"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { AdminAlertStrip } from "@/lib/admin/alerts";
import {
  ADMIN_TAB_GROUPS,
  ADMIN_TABS,
  type AdminTabId,
} from "@/lib/admin/tabs";

export type AdminNavKey = AdminTabId;

function AlertChip({
  label,
  value,
  warn,
  href,
  onClick,
}: {
  label: string;
  value: string;
  warn?: boolean;
  href?: string;
  onClick?: () => void;
}) {
  const className = `inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
    warn
      ? "border-[var(--danger)]/35 bg-[var(--danger)]/[.08] text-[var(--danger)]"
      : "border-white/[.08] bg-white/[.03] text-[var(--muted-2)]"
  }`;
  const inner = (
    <>
      <span className="font-medium text-white/40">{label}</span>
      <span>{value}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={`${className} hover:border-white/20`} onClick={onClick}>
        {inner}
      </button>
    );
  }
  if (href) {
    return (
      <Link href={href} className={`${className} hover:border-white/20`}>
        {inner}
      </Link>
    );
  }
  return <span className={className}>{inner}</span>;
}

function TabButton({
  tab,
  active,
  onSelect,
  compact,
}: {
  tab: (typeof ADMIN_TABS)[number];
  active: boolean;
  onSelect?: (id: AdminTabId) => void;
  compact?: boolean;
}) {
  const className = compact
    ? `whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition ${
        active
          ? "bg-[var(--accent)] text-white shadow-[0_0_0_1px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
          : "bg-white/[.04] text-[var(--muted)] hover:bg-white/[.07] hover:text-white"
      }`
    : `group relative flex w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/35"
          : "text-[var(--muted)] hover:bg-white/[.04] hover:text-white"
      }`;
  const bar = !compact ? (
    <span
      className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition ${
        active ? "bg-[var(--accent)]" : "bg-transparent group-hover:bg-white/15"
      }`}
      aria-hidden
    />
  ) : null;

  if (onSelect) {
    return (
      <button
        type="button"
        className={className}
        aria-current={active ? "page" : undefined}
        onClick={() => onSelect(tab.id)}
      >
        {bar}
        {tab.label}
      </button>
    );
  }
  return (
    <Link
      href={`/admin?tab=${tab.id}`}
      className={className}
      aria-current={active ? "page" : undefined}
    >
      {bar}
      {tab.label}
    </Link>
  );
}

export function AdminShell({
  active,
  role = "admin",
  username,
  title,
  description,
  alerts,
  onSelect,
  children,
}: {
  active: AdminNavKey;
  role?: "admin" | "moderator";
  username: string;
  title: string;
  description?: string;
  alerts?: AdminAlertStrip | null;
  onSelect?: (tab: AdminTabId) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  const links = useMemo(
    () => ADMIN_TABS.filter((l) => role === "admin" || !l.adminOnly),
    [role],
  );

  const grouped = useMemo(() => {
    return ADMIN_TAB_GROUPS.map((g) => ({
      ...g,
      tabs: links.filter((t) => t.group === g.id),
    })).filter((g) => g.tabs.length > 0);
  }, [links]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!onSelect) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const idx = links.findIndex((t) => t.id === active);
      if (idx < 0) return;
      const next =
        e.key === "ArrowDown"
          ? links[(idx + 1) % links.length]
          : links[(idx - 1 + links.length) % links.length];
      onSelect(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, links, onSelect]);

  const sideNav = (
    <nav aria-label="Разделы админки" className="space-y-4">
      {grouped.map((g) => (
        <div key={g.id}>
          <p className="sticky top-0 z-[1] mb-1 bg-[var(--background)]/95 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/35 backdrop-blur">
            {g.label}
          </p>
          <ul className="space-y-0.5">
            {g.tabs.map((tab) => (
              <li key={tab.id}>
                <TabButton
                  tab={tab}
                  active={tab.id === active}
                  onSelect={
                    onSelect
                      ? (id) => {
                          onSelect(id);
                          setOpen(false);
                        }
                      : undefined
                  }
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="page-wrap py-8 md:py-10">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
        <aside className="hidden w-48 shrink-0 lg:block xl:w-52">
          <div className="sticky top-24 space-y-4">
            <div>
              <p className="font-logo text-lg font-extrabold tracking-tight">Админ</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">@{username}</p>
            </div>
            {sideNav}
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mb-3 flex items-center justify-between gap-3 lg:hidden">
            <div className="min-w-0">
              <p className="font-logo text-lg font-extrabold">Админ</p>
              <p className="truncate text-xs text-[var(--muted)]">@{username}</p>
            </div>
            <button
              type="button"
              className="btn btn-ghost !rounded-xl !px-3.5 !py-2 text-sm"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(true)}
            >
              Меню
            </button>
          </div>

          <nav
            className="mb-4 overflow-x-auto overscroll-x-contain pb-1 lg:hidden [-webkit-overflow-scrolling:touch]"
            aria-label="Разделы админки"
          >
            <ul className="flex w-max gap-1.5">
              {links.map((tab) => (
                <li key={tab.id}>
                  <TabButton
                    tab={tab}
                    active={tab.id === active}
                    compact
                    onSelect={onSelect}
                  />
                </li>
              ))}
            </ul>
          </nav>

          {open ? (
            <div className="fixed inset-0 z-[800] lg:hidden" role="dialog" aria-modal="true">
              <button
                type="button"
                className="absolute inset-0 bg-black/70"
                aria-label="Закрыть"
                onClick={() => setOpen(false)}
              />
              <div
                id={panelId}
                className="absolute left-0 top-0 flex h-full w-[min(18rem,88vw)] flex-col border-r border-white/[.08] bg-[#0c0c0c] p-4 shadow-2xl"
              >
                <div className="mb-4 flex items-center justify-between">
                  <p className="font-logo text-lg font-bold">Разделы</p>
                  <button
                    ref={closeRef}
                    type="button"
                    className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-sm"
                    onClick={() => setOpen(false)}
                  >
                    Закрыть
                  </button>
                </div>
                {sideNav}
              </div>
            </div>
          ) : null}

          {alerts ? (
            <div className="mb-5 flex flex-wrap gap-2">
              <AlertChip
                label="Cron"
                value={alerts.cronLagLabel}
                warn={alerts.cronLagWarn}
                href={onSelect ? undefined : "/admin?tab=health"}
                onClick={onSelect ? () => onSelect("health") : undefined}
              />
              <AlertChip
                label="Диск"
                value={alerts.diskLabel}
                warn={alerts.diskWarn}
                href={onSelect ? undefined : "/admin?tab=health"}
                onClick={onSelect ? () => onSelect("health") : undefined}
              />
              <AlertChip
                label="Сбои jobs"
                value={String(alerts.failedJobs)}
                warn={alerts.failedJobs > 0}
                href={onSelect ? undefined : "/admin?tab=health"}
                onClick={onSelect ? () => onSelect("health") : undefined}
              />
              <AlertChip
                label="Жалобы"
                value={String(alerts.openReports)}
                warn={alerts.openReports > 0}
                href={onSelect ? undefined : "/admin?tab=moderation"}
                onClick={onSelect ? () => onSelect("moderation") : undefined}
              />
            </div>
          ) : null}

          <header className="mb-6">
            <h1 className="font-logo text-3xl font-extrabold tracking-tight md:text-4xl">
              <span className="mr-3 inline-block h-[0.92em] w-[5px] rounded-[2px] bg-[var(--accent)] align-[-0.08em]" />
              {title}
            </h1>
            {description ? (
              <p className="mt-2 text-sm font-medium text-white/45">{description}</p>
            ) : null}
          </header>

          {children}
        </div>
      </div>
    </div>
  );
}

/** @deprecated Prefer AdminShell — kept for any leftover imports. */
export function AdminNav({
  active,
  role = "admin",
}: {
  active: AdminNavKey;
  role?: "admin" | "moderator";
}) {
  const links = ADMIN_TABS.filter((l) => role === "admin" || !l.adminOnly);
  return (
    <nav className="mt-4 flex flex-wrap gap-1 border-b border-white/[.06] pb-3">
      {links.map((tab) => {
        const on = active === tab.id;
        return (
          <Link
            key={tab.id}
            href={`/admin?tab=${tab.id}`}
            className={`rounded-xl px-3 py-1.5 text-sm transition ${
              on
                ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                : "text-[var(--muted)] hover:text-[var(--fg)]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
