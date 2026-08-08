import { AdminDropsPanel } from "@/components/admin-drops-panel";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Drop Night" };

export default async function AdminDropsPage() {
  const me = await requireAdmin();
  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Drop Night · @{me.username}
      </p>
      <AdminNav active="drops" />
      <AdminDropsPanel />
    </div>
  );
}
