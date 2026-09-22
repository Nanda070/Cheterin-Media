"use client";

import type { TrustLevel } from "@/lib/watch/source-trust-shared";
import { trustLevelLabel } from "@/lib/watch/source-trust-shared";

const DOT: Record<TrustLevel, string> = {
  good: "bg-emerald-400",
  fair: "bg-amber-400",
  poor: "bg-rose-400",
  unknown: "bg-white/30",
};

/** Compact traffic-light for provider menus / chips. */
export function SourceTrustBadge({
  level,
  uptime,
  className = "",
}: {
  level: TrustLevel;
  uptime?: number;
  className?: string;
}) {
  const title =
    typeof uptime === "number"
      ? `${trustLevelLabel(level)} · ${uptime}%`
      : trustLevelLabel(level);
  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      title={title}
      aria-label={title}
    >
      <span
        className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${DOT[level]}`}
        aria-hidden
      />
      {typeof uptime === "number" && level !== "unknown" ? (
        <span className="text-[10px] tabular-nums text-[var(--muted)]">
          {uptime}%
        </span>
      ) : null}
    </span>
  );
}
