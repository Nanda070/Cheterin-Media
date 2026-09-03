import { desc, sql } from "drizzle-orm";
import { AdminShell } from "@/components/admin-shell";
import { AdminThreadsPanel } from "@/components/admin-threads-panel";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { requireAdminOrModerator } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";

export const metadata = { title: "Админ · Чреды" };

export default async function AdminThreadsPage() {
  const me = await requireAdminOrModerator();
  const rows = getDb()
    .select()
    .from(threads)
    .where(sql`${threads.status} != 'deleted'`)
    .orderBy(desc(threads.pinned), desc(threads.publishedAt))
    .limit(200)
    .all();

  const items = rows.map((row) => ({
    publicId: row.publicId,
    title: row.title,
    description: row.description,
    authorUsername: row.authorUsername,
    status: row.status,
    pinned: Boolean(row.pinned),
    publishedAt:
      row.publishedAt instanceof Date
        ? row.publishedAt.toISOString()
        : new Date(row.publishedAt as unknown as number).toISOString(),
  }));
  const alerts = getAdminAlertStrip();

  return (
    <AdminShell
      active="threads"
      role={me.isAdmin ? "admin" : "moderator"}
      username={me.username}
      title="Чреды"
      description="Модерация чредов"
      alerts={alerts}
    >
      <AdminThreadsPanel initialItems={items} />
    </AdminShell>
  );
}
