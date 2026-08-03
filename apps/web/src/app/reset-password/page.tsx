import { ResetPasswordForm } from "@/components/reset-password-form";

export const metadata = { title: "Новый пароль" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="page-wrap flex justify-center py-14">
      <ResetPasswordForm token={token || ""} />
    </div>
  );
}
