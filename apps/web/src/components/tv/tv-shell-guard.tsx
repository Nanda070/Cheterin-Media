"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { isTvPath, isTvShellUserAgent } from "@/lib/tv/detect";
import { mapPathToTv } from "@/lib/tv/links";

/**
 * Soft-nav safety net for Android TV WebView: client Link clicks to `/` (etc.)
 * do not hit `shouldOverrideUrlLoading`, so bounce back into `/tv/*`.
 */
export function TvShellGuard() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    if (!isTvShellUserAgent(navigator.userAgent)) return;
    if (isTvPath(pathname)) return;
    // Never trap API/asset paths (should not reach RSC pages anyway).
    if (
      pathname.startsWith("/api/") ||
      pathname.startsWith("/_next/") ||
      pathname.startsWith("/icons/")
    ) {
      return;
    }
    const dest = mapPathToTv(pathname);
    if (dest && dest !== pathname) {
      router.replace(dest);
    }
  }, [pathname, router]);

  return null;
}
