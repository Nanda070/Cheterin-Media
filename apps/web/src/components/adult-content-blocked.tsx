import Link from "next/link";
import { ADULT_BLOCKED_MESSAGE } from "@/lib/anime/adult";

/** Friendly gate when a viewer without 18+ hits a hentai title URL. */
export function AdultContentBlocked() {
  return (
    <div className="page-wrap flex min-h-[50vh] flex-col items-center justify-center py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--danger)]">
        18+
      </p>
      <h1 className="mt-3 font-logo text-3xl font-black md:text-4xl">Контент скрыт</h1>
      <p className="mt-3 max-w-md text-sm text-[var(--muted-2)]">{ADULT_BLOCKED_MESSAGE}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link href="/catalog" className="btn btn-primary">
          В каталог
        </Link>
        <Link href="/" className="btn btn-ghost">
          На главную
        </Link>
      </div>
    </div>
  );
}
