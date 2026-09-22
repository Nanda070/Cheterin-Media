import { gte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { providerSlaSamples, resolveMetrics } from "@/lib/db/schema";
import {
  normalizeTrustProvider,
  trustLevel,
  type ProviderTrust,
} from "@/lib/watch/source-trust-shared";

export type { ProviderTrust, TrustLevel } from "@/lib/watch/source-trust-shared";
export {
  normalizeTrustProvider,
  rankProvidersByTrust,
  trustLevel,
  trustLevelLabel,
} from "@/lib/watch/source-trust-shared";

const WINDOW_MS = 7 * 86400_000;

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function summarize(
  by: Record<string, { ok: number; fail: number; latency: number[] }>,
): ProviderTrust[] {
  return Object.entries(by)
    .map(([provider, v]) => {
      const samples = v.ok + v.fail;
      const uptime =
        samples > 0 ? Math.round((1000 * v.ok) / samples) / 10 : 100;
      return {
        provider,
        uptime,
        samples,
        avgLatencyMs: avg(v.latency),
        level: trustLevel(uptime, samples),
      };
    })
    .sort((a, b) => a.provider.localeCompare(b.provider));
}

/**
 * Public source-trust snapshot for the last 7 days.
 * Prefers `provider_sla_samples`; falls back to `resolve_metrics` when SLA is empty.
 */
export function getProviderTrustSummary(opts?: {
  sinceMs?: number;
}): ProviderTrust[] {
  const db = getDb();
  const since = new Date(Date.now() - (opts?.sinceMs ?? WINDOW_MS));

  const slaRows = db
    .select()
    .from(providerSlaSamples)
    .where(gte(providerSlaSamples.createdAt, since))
    .all();

  if (slaRows.length) {
    const by: Record<string, { ok: number; fail: number; latency: number[] }> = {};
    for (const r of slaRows) {
      const p = normalizeTrustProvider(r.provider);
      if (!p) continue;
      const b = (by[p] ||= { ok: 0, fail: 0, latency: [] });
      if (r.ok) b.ok++;
      else b.fail++;
      if (r.latencyMs != null) b.latency.push(r.latencyMs);
    }
    return summarize(by);
  }

  // Fallback: resolve_metrics (24h retention — still useful until SLA fills).
  const metricRows = db
    .select()
    .from(resolveMetrics)
    .where(gte(resolveMetrics.createdAt, since))
    .all();
  const by: Record<string, { ok: number; fail: number; latency: number[] }> = {};
  for (const r of metricRows) {
    const p = normalizeTrustProvider(r.provider);
    if (!p) continue;
    const b = (by[p] ||= { ok: 0, fail: 0, latency: [] });
    const ok = r.status >= 200 && r.status < 400;
    if (ok) b.ok++;
    else b.fail++;
    if (r.latencyMs != null) b.latency.push(r.latencyMs);
  }
  return summarize(by);
}
