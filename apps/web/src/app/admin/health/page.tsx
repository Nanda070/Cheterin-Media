import { AdminCachePanel } from "@/components/admin-cache-panel";
import { AdminDbPanel } from "@/components/admin-db-panel";
import { AdminFlagsPanel } from "@/components/admin-flags-panel";
import { AdminNav } from "@/components/admin-nav";
import { getAdminHealth } from "@/lib/admin/health";
import { requireAdmin } from "@/lib/auth/session";

export const metadata = { title: "Админ · Health" };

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

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl">
        <span className="section-bar" />
        Админ
      </h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Состояние сервисов · @{me.username}
      </p>
      <AdminNav active="health" />

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Status
          label="Bridge ping"
          value={health.bridgeOk ? "ok" : "unreachable"}
          ok={health.bridgeOk}
        />
        <Status
          label="Hanime bridge"
          value={
            health.hanimeOk === null ? "—" : health.hanimeOk ? "ok" : "down"
          }
          ok={health.hanimeOk}
        />
        <Status
          label="Catalog total"
          value={
            health.catalogTotal === null
              ? health.bridgeOk
                ? "n/a"
                : "—"
              : String(health.catalogTotal)
          }
          ok={health.catalogTotal !== null ? true : null}
        />
        <Status label="Next RSS" value={`${health.processRssMb} МБ`} />
        <Status label="Next uptime" value={health.processUptime} />
        <Status
          label="RAM (host)"
          value={ramLabel}
          ok={
            health.ramUsedMb != null && health.ramTotalMb != null
              ? health.ramUsedMb / health.ramTotalMb < 0.9
              : null
          }
        />
        <Status
          label="Swap (host)"
          value={swapLabel}
          ok={
            health.swapUsedMb != null && health.swapTotalMb
              ? health.swapUsedMb / Math.max(health.swapTotalMb, 1) < 0.5
              : null
          }
        />
        <Status
          label="SMTP configured"
          value={health.smtpConfigured ? "yes" : "no"}
          ok={health.smtpConfigured}
        />
        <Status
          label="Resolve p95 (24h)"
          value={
            health.resolveP95Ms != null ? `${health.resolveP95Ms} ms` : "—"
          }
          ok={
            health.resolveP95Ms != null ? health.resolveP95Ms < 4000 : null
          }
        />
        <Status
          label="Resolve 502 (24h)"
          value={String(health.resolve502Count)}
          ok={health.resolve502Count === 0}
        />
        <Status
          label="Gateway 502 total"
          value={String(health.gateway502Total)}
          ok={health.gateway502Total === 0}
        />
        <Status
          label="Snapshot hit rate"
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
      <AdminFlagsPanel />
    </div>
  );
}
