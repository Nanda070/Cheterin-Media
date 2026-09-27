import { AuthForm } from "@/components/auth-form";
import { loginAction } from "@/lib/auth/actions";
import { safeAuthNext } from "@/lib/auth/safe-next";
import { getCurrentUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export const metadata = { title: "Вход" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeAuthNext(params.next, "/");
  const user = await getCurrentUser();
  if (user) redirect(next);

  const banned = params.error === "banned";

  return (
    <div className="page-wrap flex flex-col items-center gap-4 py-14">
      {banned ? (
        <p className="max-w-md rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]">
          Аккаунт заблокирован. Обратитесь к администрации.
        </p>
      ) : null}
      <AuthForm mode="login" action={loginAction} next={next} />
    </div>
  );
}
