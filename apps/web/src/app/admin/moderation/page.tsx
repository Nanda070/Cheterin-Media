import { AdminModerationPanel } from "@/components/admin-moderation-panel";
import { AdminShell } from "@/components/admin-shell";
import type { AdminUnifiedReport } from "@/lib/admin/types";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { requireAdminOrModerator } from "@/lib/auth/session";

export const metadata = { title: "Админ · Жалобы" };

async function loadOpenReports(): Promise<AdminUnifiedReport[]> {
  // Server can't call own absolute URL reliably — reuse list via fetch to relative
  // is awkward; hit DB through the same logic by importing GET is heavy.
  // Soft: start empty; client panel loads immediately.
  return [];
}

export default async function AdminModerationPage() {
  const me = await requireAdminOrModerator();
  const reports = await loadOpenReports();
  const alerts = getAdminAlertStrip();

  return (
    <AdminShell
      active="moderation"
      role={me.isAdmin ? "admin" : "moderator"}
      username={me.username}
      title="Жалобы"
      description="Жалобы на чреды, комментарии и шортсы"
      alerts={alerts}
    >
      <AdminModerationPanel initialReports={reports} />
    </AdminShell>
  );
}
