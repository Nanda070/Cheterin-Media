import Link from "next/link";
import { CHANGELOG_ENTRIES } from "@/lib/changelog/entries";

export const metadata = {
  title: "Devblog",
  description: "История обновлений ChetMedia",
};

function formatDate(ymd: string) {
  try {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(y, m - 1, d));
  } catch {
    return ymd;
  }
}

export default function DevblogPage() {
  return (
    <div className="page-wrap py-10 md:py-14">
      <div className="mx-auto max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Архив
        </p>
        <h1 className="font-logo mt-2 text-4xl font-black tracking-tight md:text-5xl">
          Devblog
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Полная история обновлений ChetMedia. Отдельный от одноразового окна «Что нового».
        </p>

        <ol className="mt-10 space-y-10">
          {CHANGELOG_ENTRIES.map((entry) => (
            <li key={entry.id} className="relative border-l border-white/[.1] pl-5">
              <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
              <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                {formatDate(entry.date)}
              </p>
              <h2 className="mt-1 text-xl font-bold">{entry.title}</h2>
              <ul className="mt-3 space-y-1.5 text-sm text-[var(--muted-2)]">
                {entry.items.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <p className="mt-12 text-sm text-[var(--muted)]">
          <Link href="/" className="text-[var(--accent)] hover:underline">
            На главную
          </Link>
        </p>
      </div>
    </div>
  );
}
