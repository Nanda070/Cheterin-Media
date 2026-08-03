import { AuthForm } from "@/components/auth-form";
import { registerAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export const metadata = { title: "Регистрация" };

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/");

  return (
    <div className="page-wrap flex justify-center py-14">
      <AuthForm mode="register" action={registerAction} />
    </div>
  );
}
