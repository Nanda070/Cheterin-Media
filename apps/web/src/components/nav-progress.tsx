"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  clearNavPending,
  getNavPending,
  subscribeNavPending,
} from "@/lib/nav-pending";

/** Fixed top accent bar while a client soft-nav is in flight. */
export function NavProgress() {
  const pending = useSyncExternalStore(
    subscribeNavPending,
    getNavPending,
    () => false,
  );
  const pathname = usePathname();

  useEffect(() => {
    clearNavPending();
  }, [pathname]);

  useEffect(() => {
    if (!pending) return;
    const t = window.setTimeout(clearNavPending, 12_000);
    return () => window.clearTimeout(t);
  }, [pending]);

  return (
    <div
      aria-hidden
      className={`cm-nav-progress pointer-events-none fixed inset-x-0 top-0 z-[200] h-[2px] ${
        pending ? "cm-nav-progress--active" : ""
      }`}
    >
      <div className="cm-nav-progress-bar" />
    </div>
  );
}
