import { notFound } from "next/navigation";
import { ValqauymPanel } from "@/components/valqauym-panel";
import { getValqauymAdmin } from "@/lib/valqauym/panel";

export const metadata = { title: "Val Qauym", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ValqauymAdminPage() {
  if (!(await getValqauymAdmin())) notFound();
  return (
    <div className="page-wrap pb-20 pt-8">
      <h1 className="mb-1 text-2xl font-bold">Val Qauym</h1>
      <p className="mb-6 text-sm text-[var(--muted)]">
        Панель действует только на Drop Night и комнаты Val Qauym. Все действия пишутся в журнал.
      </p>
      <ValqauymPanel />
    </div>
  );
}
