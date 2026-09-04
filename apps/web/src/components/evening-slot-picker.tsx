"use client";

import Link from "next/link";

const SLOTS = [45, 90, 180] as const;

export function EveningSlotPicker({ current }: { current: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SLOTS.map((s) => (
        <Link
          key={s}
          href={`/discover?slot=${s}`}
          className={`rounded-full border px-3 py-1 text-sm ${
            current === s
              ? "border-[var(--accent)] text-[var(--accent)]"
              : "border-white/10 text-[var(--muted)] hover:border-white/25"
          }`}
        >
          {s} мин
        </Link>
      ))}
    </div>
  );
}
