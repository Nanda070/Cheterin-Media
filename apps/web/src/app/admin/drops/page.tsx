import { AdminDropsPanel } from "@/components/admin-drops-panel";
import { AdminShell } from "@/components/admin-shell";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Админ · Дропы" };

export default async function AdminDropsPage() {
  const me = await requireAdmin();
  const alerts = getAdminAlertStrip();
  return (
    <AdminShell
      active="drops"
      username={me.username}
      title="Дропы"
      description="Расписание Drop Night"
      alerts={alerts}
    >
      <AdminDropsPanel />
    </AdminShell>
  );
}
