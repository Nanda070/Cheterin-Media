import { desc, eq, sql } from "drizzle-orm";
import { AdminNav } from "@/components/admin-nav";
import { AdminUsersPanel } from "@/components/admin-users-panel";
import type { AdminStats, AdminUserRow, BanAuditRow } from "@/lib/admin/types";
import { requireAdminOrModerator } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { banAuditLog, commentReports, comments, rooms, users } from "@/lib/db/schema";

export const metadata = { title: "Админ" };

function toRow(u: typeof users.$inferSelect): AdminUserRow {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    role: u.role,
    banned: Boolean(u.banned),
    bannedAt: u.bannedAt ? u.bannedAt.toISOString() : null,
    adultContent: Boolean(u.adultContent),
    createdAt: u.createdAt.toISOString(),
  };
}

function toAudit(row: typeof banAuditLog.$inferSelect): BanAuditRow {
  return {
    id: row.id,
    actorId: row.actorId,
    actorUsername: row.actorUsername,
    targetId: row.targetId,
    targetUsername: row.targetUsername,
    action: row.action === "unban" ? "unban" : "ban",
    createdAt: row.createdAt.toISOString(),
  };
}

function loadStats(): AdminStats {
  const db = getDb();
  const usersRow = db.select({ n: sql<number>`count(*)` }).from(users).get();
  const bannedRow = db
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.banned, true))
    .get();
  const roomsRow = db.select({ n: sql<number>`count(*)` }).from(rooms).get();
  const commentsRow = db.select({ n: sql<number>`count(*)` }).from(comments).get();
  const reportsRow = db
    .select({ n: sql<number>`count(*)` })
    .from(commentReports)
    .where(eq(commentReports.status, "open"))
    .get();
  return {
    users: Number(usersRow?.n ?? 0),
    banned: Number(bannedRow?.n ?? 0),
    rooms: Number(roomsRow?.n ?? 0),
    comments: Number(commentsRow?.n ?? 0),
    openReports: Number(reportsRow?.n ?? 0),
  };
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</p>
      <p className="mt-1 font-logo text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

export default async function AdminPage() {
  const me = await requireAdminOrModerator();
  const db = getDb();
  const rows = db.select().from(users).orderBy(desc(users.createdAt)).all();
  const auditRows = db
    .select()
    .from(banAuditLog)
    .orderBy(desc(banAuditLog.createdAt))
    .limit(100)
    .all();
  const stats = loadStats();

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Управление пользователями · @{me.username}
      </p>
      <AdminNav active="users" role={me.isAdmin ? "admin" : "moderator"} />

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Пользователи" value={stats.users} />
        <Stat label="Забанены" value={stats.banned} />
        <Stat label="Комнаты" value={stats.rooms} />
        <Stat label="Комментарии" value={stats.comments} />
        <Stat label="Жалобы" value={stats.openReports} />
      </div>

      <AdminUsersPanel
        initialUsers={rows.map(toRow)}
        initialBanAudit={auditRows.map(toAudit)}
        meId={me.id}
        canManageRoles={me.isAdmin}
      />
    </div>
  );
}
