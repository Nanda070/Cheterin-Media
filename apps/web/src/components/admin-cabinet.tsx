"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminAuditPanel } from "@/components/admin-audit-panel";
import { AdminDropsPanel } from "@/components/admin-drops-panel";
import { AdminFlagsPanel } from "@/components/admin-flags-panel";
import { AdminHealthPanel } from "@/components/admin-health-panel";
import { AdminMatchingPanel } from "@/components/admin-matching-panel";
import { AdminModerationPanel } from "@/components/admin-moderation-panel";
import { AdminRoomsPanel } from "@/components/admin-rooms-panel";
import { AdminShell } from "@/components/admin-shell";
import { AdminTicketsPanel } from "@/components/admin-tickets-panel";
import {
  AdminThreadsPanel,
  type AdminThreadRow,
} from "@/components/admin-threads-panel";
import { AdminUsersSection } from "@/components/admin-users-section";
import { AdminChallengePanel } from "@/components/admin-challenge-panel";
import type { AdminAlertStrip } from "@/lib/admin/alerts";
import {
  ADMIN_LAST_TAB_KEY,
  adminTabMeta,
  parseAdminTab,
  type AdminTabId,
} from "@/lib/admin/tabs";

function AdminThreadsSection() {
  const [items, setItems] = useState<AdminThreadRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/threads?all=1");
        const data = (await res.json()) as {
          items?: AdminThreadRow[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Ошибка");
        if (!cancelled) setItems(data.items || []);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Ошибка");
          setItems([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="text-sm text-[var(--danger)]">{error}</p>;
  if (items === null) {
    return <p className="text-sm text-[var(--muted)]">Загрузка…</p>;
  }
  return <AdminThreadsPanel initialItems={items} />;
}

export function AdminCabinet({
  initialTab,
  hasExplicitTab = false,
  role,
  username,
  alerts,
  meId,
  canManageRoles,
  canResetPasswords = canManageRoles,
}: {
  initialTab: AdminTabId;
  hasExplicitTab?: boolean;
  role: "admin" | "moderator";
  username: string;
  alerts: AdminAlertStrip | null;
  meId: string;
  canManageRoles: boolean;
  canResetPasswords?: boolean;
}) {
  const router = useRouter();
  const [active, setActive] = useState<AdminTabId>(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActive(initialTab);
  }

  useEffect(() => {
    if (hasExplicitTab) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem(ADMIN_LAST_TAB_KEY);
        if (!raw) return;
        const remembered = parseAdminTab(raw, role === "admin");
        if (remembered !== initialTab) {
          setActive(remembered);
          router.replace(`/admin?tab=${remembered}`, { scroll: false });
        }
      } catch {
        /* ignore */
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTab = useCallback(
    (id: AdminTabId) => {
      setActive(id);
      try {
        localStorage.setItem(ADMIN_LAST_TAB_KEY, id);
      } catch {
        /* ignore */
      }
      router.replace(`/admin?tab=${id}`, { scroll: false });
    },
    [router],
  );

  const meta = adminTabMeta(active);

  return (
    <AdminShell
      active={active}
      role={role}
      username={username}
      title={meta.title}
      description={meta.description}
      alerts={alerts}
      onSelect={selectTab}
    >
      {active === "users" ? (
        <AdminUsersSection
          meId={meId}
          canManageRoles={canManageRoles}
          canResetPasswords={canResetPasswords}
        />
      ) : null}
      {active === "rooms" ? <AdminRoomsPanel /> : null}
      {active === "threads" ? <AdminThreadsSection /> : null}
      {active === "moderation" ? <AdminModerationPanel /> : null}
      {active === "tickets" ? <AdminTicketsPanel /> : null}
      {active === "drops" ? <AdminDropsPanel /> : null}
      {active === "matching" ? <AdminMatchingPanel /> : null}
      {active === "health" ? <AdminHealthPanel /> : null}
      {active === "flags" ? <AdminFlagsPanel /> : null}
      {active === "audit" ? <AdminAuditPanel /> : null}
      {active === "challenge" ? <AdminChallengePanel /> : null}
    </AdminShell>
  );
}
