"use client";

import { usePathname } from "next/navigation";
import { isTvPath } from "@/lib/tv/detect";

/** Hide desktop/mobile chrome on `/tv` routes so the 10-foot shell owns the viewport. */
export function HideWhenTv({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isTvPath(pathname)) return null;
  return <>{children}</>;
}
