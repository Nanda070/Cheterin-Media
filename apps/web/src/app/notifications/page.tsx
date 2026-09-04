import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NotificationsClient } from "@/components/notifications-client";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { notifications } from "@/lib/db/schema";

export const metadata = { title: "Уведомления" };

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/notifications");

  const rows = getDb()
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(80)
    .all();

  const items = rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    body: r.body,
    href: r.href,
    channel: r.channel || "inapp",
    priority: r.priority ?? 0,
    readAt: r.readAt ? r.readAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));

  return (
    <div className="page-wrap py-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-title !text-3xl">
            <span className="section-bar" />
            Уведомления
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Единый инбокс: сайт, Telegram, Discord и браузер — с приоритетом и статусом прочтения.
            Каналы настраиваются в{" "}
            <Link href="/settings?tab=notifications" className="text-[var(--accent)] hover:underline">
              кабинете
            </Link>
            .
          </p>
        </div>
        <Link href="/" className="text-sm text-[var(--accent)] hover:underline">
          На главную
        </Link>
      </div>
      <NotificationsClient initialItems={items} />
    </div>
  );
}
