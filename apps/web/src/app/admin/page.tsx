import { AdminCabinet } from "@/components/admin-cabinet";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { parseAdminTab } from "@/lib/admin/tabs";
import { requireAdminOrModerator } from "@/lib/auth/session";

export const metadata = { title: "Админ" };

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const me = await requireAdminOrModerator();
  const params = await searchParams;
  const hasExplicitTab = Boolean(params.tab);
  const tab = parseAdminTab(params.tab, me.isAdmin);
  const alerts = getAdminAlertStrip();

  return (
    <AdminCabinet
      initialTab={tab}
      hasExplicitTab={hasExplicitTab}
      role={me.isAdmin ? "admin" : "moderator"}
      username={me.username}
      alerts={alerts}
      meId={me.id}
      canManageRoles={me.isAdmin}
      canResetPasswords={me.isAdmin}
    />
  );
}
