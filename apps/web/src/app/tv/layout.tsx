import type { Metadata } from "next";
import { TvShell } from "@/components/tv/tv-shell";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "TV",
  description: "ChetMedia для телевизора — каталог и просмотр с пульта",
  robots: { index: false, follow: false },
};

export default async function TvLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return <TvShell loggedIn={Boolean(user)}>{children}</TvShell>;
}
