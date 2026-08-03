import { checkAnicliHealth, fetchUnifiedCatalog } from "@/lib/anicli/client";
import type { AdminHealth } from "@/lib/admin/types";
import { getSmtpConfig } from "@/lib/mail/smtp";

/** Health probes for admin — never returns secrets or raw env values. */
export async function getAdminHealth(): Promise<AdminHealth> {
  const smtpConfigured = getSmtpConfig() !== null;
  const bridgeOk = await checkAnicliHealth();

  let catalogTotal: number | null = null;
  if (bridgeOk) {
    try {
      const { meta } = await fetchUnifiedCatalog({ page: 1, limit: 1 });
      const total = (meta as { total?: number } | undefined)?.total;
      if (typeof total === "number" && Number.isFinite(total)) {
        catalogTotal = total;
      }
    } catch {
      catalogTotal = null;
    }
  }

  return { bridgeOk, catalogTotal, smtpConfigured };
}
