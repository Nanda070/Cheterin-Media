export type TrustLevel = "good" | "fair" | "poor" | "unknown";

export type ProviderTrust = {
  provider: string;
  uptime: number;
  samples: number;
  avgLatencyMs: number | null;
  level: TrustLevel;
};

const MIN_SAMPLES = 5;

/** Map rolling uptime % → traffic-light level for UI badges. */
export function trustLevel(uptime: number, samples: number): TrustLevel {
  if (samples < MIN_SAMPLES) return "unknown";
  if (uptime >= 95) return "good";
  if (uptime >= 80) return "fair";
  return "poor";
}

export function trustLevelLabel(level: TrustLevel): string {
  switch (level) {
    case "good":
      return "Стабильно";
    case "fair":
      return "Средне";
    case "poor":
      return "Сбои";
    default:
      return "Мало данных";
  }
}

/** Canonical provider id from resolve metric tags like `kodik:timeout`. */
export function normalizeTrustProvider(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = String(raw).split(":")[0]?.trim().toLowerCase() || "";
  if (!base || base === "unknown") return null;
  return base.slice(0, 32);
}

/** Prefer higher uptime, then lower latency — for «Авто» / best-source hints. */
export function rankProvidersByTrust(
  providers: string[],
  trust: ProviderTrust[],
): string[] {
  const map = new Map(trust.map((t) => [t.provider, t]));
  return [...providers].sort((a, b) => {
    const ta = map.get(a);
    const tb = map.get(b);
    const ua = ta?.uptime ?? -1;
    const ub = tb?.uptime ?? -1;
    if (ub !== ua) return ub - ua;
    const la = ta?.avgLatencyMs ?? 99999;
    const lb = tb?.avgLatencyMs ?? 99999;
    return la - lb;
  });
}
