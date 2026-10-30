"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return { d, h, m, s, total };
}

export function DropCountdown({ startsAt }: { startsAt: string }) {
  const target = new Date(startsAt).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Server render and first client render show a placeholder: no hydration mismatch.
  if (now === null) {
    return (
      <p className="font-logo text-lg font-extrabold tracking-tight tabular-nums text-[var(--muted)]">
        --:--:--
      </p>
    );
  }

  const { d, h, m, s, total } = parts(target - now);

  if (total <= 0) {
    return (
      <p className="font-logo text-lg font-extrabold text-[var(--accent)]">Сейчас</p>
    );
  }

  return (
    <p
      role="timer"
      aria-label="До старта"
      className="font-logo text-lg font-extrabold tracking-tight tabular-nums"
    >
      {d > 0 ? `${d}д ` : ""}
      {String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:
      {String(s).padStart(2, "0")}
    </p>
  );
}
