import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
        404
      </p>
      <h1 className="mt-3 font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--fg)] sm:text-4xl">
        Страница не найдена
      </h1>
      <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--muted)]">
        Такого адреса нет или страница была удалена. Вернись на главную и продолжи смотреть.
      </p>
      <Link href="/" className="btn btn-primary mt-8 px-6 py-2.5 text-sm font-semibold">
        Домой
      </Link>
    </div>
  );
}
