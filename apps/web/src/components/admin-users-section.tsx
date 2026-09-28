"use client";

import { useEffect, useState } from "react";
import { AdminUsersPanel } from "@/components/admin-users-panel";
import type { AdminStats, AdminUserRow, BanAuditRow } from "@/lib/admin/types";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</p>
      <p className="mt-1 font-logo text-3xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export function AdminUsersSection({
  meId,
  canManageRoles,
  canResetPasswords = canManageRoles,
}: {
  meId: string;
  canManageRoles: boolean;
  canResetPasswords?: boolean;
}) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [banAudit, setBanAudit] = useState<BanAuditRow[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [resolvedMeId, setResolvedMeId] = useState(meId);
  const [resolvedCanManage, setResolvedCanManage] = useState(canManageRoles);
  const [resolvedCanReset, setResolvedCanReset] = useState(canResetPasswords);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/admin/users");
        const data = (await res.json()) as {
          users?: AdminUserRow[];
          banAudit?: BanAuditRow[];
          stats?: AdminStats;
          meId?: string;
          canManageRoles?: boolean;
          canResetPasswords?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Ошибка загрузки");
        }
        if (cancelled) return;
        setUsers(data.users || []);
        setBanAudit(data.banAudit || []);
        setStats(data.stats || null);
        if (data.meId) setResolvedMeId(data.meId);
        if (typeof data.canManageRoles === "boolean") {
          setResolvedCanManage(data.canManageRoles);
        }
        if (typeof data.canResetPasswords === "boolean") {
          setResolvedCanReset(data.canResetPasswords);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Ошибка");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <p className="text-sm text-[var(--muted)]">Загрузка…</p>;
  }
  if (error) {
    return <p className="text-sm text-[var(--danger)]">{error}</p>;
  }

  return (
    <>
      {stats ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Пользователи" value={stats.users} />
          <Stat label="Забанены" value={stats.banned} />
          <Stat label="Комнаты" value={stats.rooms} />
          <Stat label="Комментарии" value={stats.comments} />
          <Stat label="Жалобы" value={stats.openReports} />
        </div>
      ) : null}
      <AdminUsersPanel
        initialUsers={users}
        initialBanAudit={banAudit}
        meId={resolvedMeId}
        canManageRoles={resolvedCanManage}
        canResetPasswords={resolvedCanReset}
      />
    </>
  );
}
