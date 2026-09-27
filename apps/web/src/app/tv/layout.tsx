import type { Metadata } from "next";
import { TvShell } from "@/components/tv/tv-shell";

export const metadata: Metadata = {
  title: "TV",
  description: "ChetMedia для телевизора — каталог и просмотр с пульта",
  robots: { index: false, follow: false },
};

export default function TvLayout({ children }: { children: React.ReactNode }) {
  return <TvShell>{children}</TvShell>;
}
