import { confirmEmailAndRedirect } from "@/lib/auth/settings-actions";

export const metadata = { title: "Подтверждение email" };

export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <div className="page-wrap py-16 text-center">
        <p className="text-[var(--muted)]">Нет токена подтверждения.</p>
      </div>
    );
  }
  await confirmEmailAndRedirect(token);
}
