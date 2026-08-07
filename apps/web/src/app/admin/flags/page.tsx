import { AdminFlagsPanel } from "@/components/admin-flags-panel";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Админ · Flags" };

export default async function AdminFlagsPage() {
  const me = await requireAdmin();

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Feature flags · @{me.username}
      </p>
      <AdminNav active="flags" />
      <AdminFlagsPanel />
    </div>
  );
}
