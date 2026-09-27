import { TvLoginForm } from "@/components/tv/tv-login-form";
import { getCurrentUser } from "@/lib/auth/session";
import { tvHomeHref } from "@/lib/tv/links";
import { redirect } from "next/navigation";

export const metadata = {
  title: "TV · Вход",
};

export default async function TvLoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(tvHomeHref());

  return (
    <div className="mx-auto max-w-2xl py-4">
      <TvLoginForm />
    </div>
  );
}
