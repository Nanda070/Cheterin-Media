import { ForgotPasswordForm } from "@/components/forgot-password-form";

export const metadata = { title: "Сброс пароля" };

export default function ForgotPasswordPage() {
  return (
    <div className="page-wrap flex justify-center py-14">
      <ForgotPasswordForm />
    </div>
  );
}
