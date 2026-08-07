import fs from "node:fs";
import { checkAnicliHealth } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached } from "@/lib/catalog/fetch-unified";
import type { AdminHealth } from "@/lib/admin/types";
import { checkHanimeHealth } from "@/lib/hanime/client";
import { getSmtpConfig } from "@/lib/mail/smtp";
import { getResolveMetricsSummary } from "@/lib/watch/resolve-guard";

function readMemInfo(): { ramUsedMb: number | null; ramTotalMb: number | null; swapUsedMb: number | null; swapTotalMb: number | null } {
  const empty = {
    ramUsedMb: null as number | null,
    ramTotalMb: null as number | null,
    swapUsedMb: null as number | null,
    swapTotalMb: null as number | null,
  };
  try {
    if (process.platform !== "linux") return empty;
    const raw = fs.readFileSync("/proc/meminfo", "utf8");
    const get = (key: string) => {
      const m = raw.match(new RegExp(`^${key}:\\s+(\\d+)`, "m"));
      return m ? Number(m[1]) : null;
    };
    const total = get("MemTotal");
    const avail = get("MemAvailable");
    const swapTotal = get("SwapTotal");
    const swapFree = get("SwapFree");
    return {
      ramTotalMb: total != null ? Math.round(total / 1024) : null,
      ramUsedMb:
        total != null && avail != null ? Math.round((total - avail) / 1024) : null,
      swapTotalMb: swapTotal != null ? Math.round(swapTotal / 1024) : null,
      swapUsedMb:
        swapTotal != null && swapFree != null
          ? Math.round((swapTotal - swapFree) / 1024)
          : null,
    };
  } catch {
    return empty;
  }
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 48) return `${Math.floor(h / 24)}д ${h % 24}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

/** Health probes for admin — never returns secrets or raw env values. */
export async function getAdminHealth(): Promise<AdminHealth> {
  const smtpConfigured = getSmtpConfig() !== null;
  const bridgeOk = await checkAnicliHealth();
  const mem = readMemInfo();
  const processRssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
  const processUptime = formatUptime(process.uptime());

  let catalogTotal: number | null = null;
  let hanimeOk: boolean | null = null;
  if (bridgeOk) {
    try {
      const { meta } = await fetchUnifiedCatalogCached({ page: 1, limit: 1 });
      const total = (meta as { total?: number } | undefined)?.total;
      if (typeof total === "number" && Number.isFinite(total)) {
        catalogTotal = total;
      }
    } catch {
      catalogTotal = null;
    }
  }

  // Port 5060 is blocked by undici fetch — use node:http via hanime client.
  try {
    hanimeOk = await checkHanimeHealth();
  } catch {
    hanimeOk = false;
  }

  const resolveMetrics = getResolveMetricsSummary();

  return {
    bridgeOk,
    catalogTotal,
    smtpConfigured,
    processRssMb,
    processUptime,
    ramUsedMb: mem.ramUsedMb,
    ramTotalMb: mem.ramTotalMb,
    swapUsedMb: mem.swapUsedMb,
    swapTotalMb: mem.swapTotalMb,
    hanimeOk,
    resolveP95Ms: resolveMetrics.resolveP95Ms,
    resolve502Count: resolveMetrics.resolve502Count,
    gateway502Total: resolveMetrics.gateway502Total,
    snapshotHitRate: resolveMetrics.snapshotHitRate,
  };
}
