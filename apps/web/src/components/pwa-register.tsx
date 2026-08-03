"use client";

import { useEffect } from "react";

/**
 * Registers the ChetMedia service worker (production only).
 * Dev is skipped so HMR / Turbopack aren't interfered with.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Installability still works via manifest; SW is best-effort.
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}
