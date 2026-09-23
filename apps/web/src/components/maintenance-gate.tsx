"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * UI-only allowlist for which *pages* still render during maintenance.
 * Mutating API enforcement lives in `lib/maintenance/gate.ts` + `proxy.ts`
 * (AUDIT-PLAN D2) — this component must not be treated as a security gate.
 */
function isMaintenanceExempt(pathname: string | null): boolean {
  if (!pathname) return false;
  // Public status + admin (must stay reachable to toggle maintenance off) + auth.
  if (pathname === "/status" || pathname.startsWith("/status/")) return true;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
  if (pathname === "/login" || pathname.startsWith("/login/")) return true;
  if (pathname === "/register" || pathname.startsWith("/register/")) return true;
  if (pathname === "/forgot-password" || pathname.startsWith("/forgot-password/"))
    return true;
  if (pathname === "/reset-password" || pathname.startsWith("/reset-password/"))
    return true;
  if (pathname === "/auth" || pathname.startsWith("/auth/")) return true;
  return false;
}

export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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

  if (state?.enabled && !isMaintenanceExempt(pathname)) {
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
