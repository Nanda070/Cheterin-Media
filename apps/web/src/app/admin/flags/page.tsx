import { AdminFlagsPanel } from "@/components/admin-flags-panel";
import { AdminShell } from "@/components/admin-shell";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Админ · Флаги" };

export default async function AdminFlagsPage() {
  const me = await requireAdmin();
  const alerts = getAdminAlertStrip();

  return (
    <AdminShell
      active="flags"
      username={me.username}
      title="Флаги"
      description="Управление функциями и раскаткой"
      alerts={alerts}
    >
      <AdminFlagsPanel />
    </AdminShell>
  );
}
