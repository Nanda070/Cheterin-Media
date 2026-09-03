import { AdminCachePanel } from "@/components/admin-cache-panel";
import { AdminDbPanel } from "@/components/admin-db-panel";
import { AdminShell } from "@/components/admin-shell";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { getAdminHealth } from "@/lib/admin/health";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Админ · Состояние" };

function Status({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok?: boolean | null;
}) {
  const tone =
    ok === true
      ? "text-[var(--success)]"
      : ok === false
        ? "text-[var(--danger)]"
        : "text-[var(--fg)]";
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-4">
      <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</p>
      <p className={`mt-1 font-logo text-xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

export default async function AdminHealthPage() {
  const me = await requireAdmin();
  const health = await getAdminHealth();

  const ramLabel =
    health.ramUsedMb != null && health.ramTotalMb != null
      ? `${health.ramUsedMb} / ${health.ramTotalMb} МБ`
      : "n/a";
  const swapLabel =
    health.swapUsedMb != null && health.swapTotalMb != null
      ? `${health.swapUsedMb} / ${health.swapTotalMb} МБ`
      : "n/a";
  const alerts = getAdminAlertStrip();

  return (
    <AdminShell
      active="health"
      username={me.username}
      title="Состояние"
      description="Состояние сервисов"
      alerts={alerts}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Status
          label="Связь с Bridge"
          value={health.bridgeOk ? "доступен" : "недоступен"}
          ok={health.bridgeOk}
        />
        <Status
          label="Каталог"
          value={
            health.catalogTotal === null
              ? health.bridgeOk
                ? "n/a"
                : "—"
              : String(health.catalogTotal)
          }
          ok={health.catalogTotal !== null ? true : null}
        />
        <Status label="Память процесса" value={`${health.processRssMb} МБ`} />
        <Status label="Аптайм процесса" value={health.processUptime} />
        <Status
          label="ОЗУ сервера"
          value={ramLabel}
          ok={
            health.ramUsedMb != null && health.ramTotalMb != null
              ? health.ramUsedMb / health.ramTotalMb < 0.9
              : null
          }
        />
        <Status
          label="Swap сервера"
          value={swapLabel}
          ok={
            health.swapUsedMb != null && health.swapTotalMb
              ? health.swapUsedMb / Math.max(health.swapTotalMb, 1) < 0.5
              : null
          }
        />
        <Status
          label="SMTP"
          value={health.smtpConfigured ? "настроен" : "не настроен"}
          ok={health.smtpConfigured}
        />
        <Status
          label="Resolve p95 (24 ч)"
          value={
            health.resolveP95Ms != null ? `${health.resolveP95Ms} мс` : "—"
          }
          ok={
            health.resolveP95Ms != null ? health.resolveP95Ms < 4000 : null
          }
        />
        <Status
          label="Resolve 502 (24 ч)"
          value={String(health.resolve502Count)}
          ok={health.resolve502Count === 0}
        />
        <Status
          label="Gateway 502 всего"
          value={String(health.gateway502Total)}
          ok={health.gateway502Total === 0}
        />
        <Status
          label="Попадания в snapshot"
          value={
            health.snapshotHitRate != null ? `${health.snapshotHitRate}%` : "—"
          }
          ok={
            health.snapshotHitRate != null ? health.snapshotHitRate >= 50 : null
          }
        />
      </div>

      <AdminCachePanel />
      <AdminDbPanel />
    </AdminShell>
  );
}
