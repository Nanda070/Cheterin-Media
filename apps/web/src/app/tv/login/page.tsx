import { TvLoginForm } from "@/components/tv/tv-login-form";
import { defaultTvAuthNext, safeAuthNext } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";
import { tvHomeHref } from "@/lib/tv/links";
import { redirect } from "next/navigation";

export const metadata = {
  title: "TV · Вход",
};

export default async function TvLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const next = safeAuthNext(params.next, defaultTvAuthNext());
  if (user) redirect(next.startsWith("/tv") ? next : tvHomeHref());

  return (
    <div className="mx-auto max-w-2xl py-4">
      <TvLoginForm next={next} />
    </div>
  );
}
