"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    enabled: boolean;
    message: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/public?resource=status")
      .then((r) => r.json())
      .then((d: { maintenance?: boolean; maintenanceMessage?: string | null }) => {
        if (!cancelled) {
          setState({
            enabled: Boolean(d.maintenance),
            message: d.maintenanceMessage || null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ enabled: false, message: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state?.enabled) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
        <h1 className="text-3xl font-bold">Техработы</h1>
        <p className="mt-3 max-w-md text-[var(--muted)]">
          {state.message || "ChetMedia временно на обслуживании. Скоро вернёмся."}
        </p>
        <Link href="/status" className="mt-6 text-[var(--accent)]">
          Страница статуса →
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
