import { AdminModerationPanel } from "@/components/admin-moderation-panel";
import { AdminNav } from "@/components/admin-nav";
import type { AdminUnifiedReport } from "@/lib/admin/types";
import { requireAdminOrModerator } from "@/lib/auth/session";

export const metadata = { title: "Модерация" };

async function loadOpenReports(): Promise<AdminUnifiedReport[]> {
  // Server can't call own absolute URL reliably — reuse list via fetch to relative
  // is awkward; hit DB through the same logic by importing GET is heavy.
  // Soft: start empty; client panel loads immediately.
  return [];
}

export default async function AdminModerationPage() {
  const me = await requireAdminOrModerator();
  const reports = await loadOpenReports();

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Жалобы на треды, комментарии и шортсы · @{me.username}
      </p>
      <AdminNav active="moderation" role={me.isAdmin ? "admin" : "moderator"} />
      <AdminModerationPanel initialReports={reports} />
    </div>
  );
}
