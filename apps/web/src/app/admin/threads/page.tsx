import { desc, sql } from "drizzle-orm";
import { AdminNav } from "@/components/admin-nav";
import { AdminThreadsPanel } from "@/components/admin-threads-panel";
import { requireAdminOrModerator } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";

export const metadata = { title: "Админ · Чредс" };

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

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Модерация чредсов · @{me.username}
      </p>
      <AdminNav active="threads" role={me.isAdmin ? "admin" : "moderator"} />
      <AdminThreadsPanel initialItems={items} />
    </div>
  );
}
