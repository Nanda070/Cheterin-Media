import Link from "next/link";
import type { ReactNode } from "react";

export type LegalSection = {
  id: string;
  title: string;
  content: ReactNode;
};

const legalNav = [
  { href: "/legal/terms", label: "Условия" },
  { href: "/legal/privacy", label: "Конфиденциальность" },
  { href: "/legal/cookies", label: "Cookies" },
  { href: "/legal/community", label: "Сообщество" },
  { href: "/legal/attribution", label: "Источники" },
  { href: "/legal/dmca", label: "DMCA" },
];

export function LegalPage({
  title,
  subtitle,
  updatedAt,
  sections,
  activePath,
}: {
  title: string;
  subtitle: string;
  updatedAt: string;
  sections: LegalSection[];
  activePath: string;
}) {
  return (
    <div className="page-wrap py-8 md:py-12">
      <div className="mb-6 flex flex-wrap gap-2">
        {legalNav.map((item) => {
          const active = item.href === activePath;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--card-border)] bg-[var(--card)] text-[var(--muted)] hover:text-white"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      <header className="card-panel relative overflow-hidden p-6 md:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[var(--accent)]/10 blur-3xl" />
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
          Юридическая информация
        </p>
        <h1 className="hero-title mt-3 text-3xl font-black tracking-tight md:text-5xl">
          {title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--muted)] md:text-base">
          {subtitle}
        </p>
        <div className="mt-5 flex flex-wrap gap-3 text-xs font-semibold text-[var(--muted)]">
          <span className="rounded-full border border-[var(--card-border)] bg-[#ffffff08] px-3 py-1">
            Обновлено: {updatedAt}
          </span>
          <span className="rounded-full border border-[var(--card-border)] bg-[#ffffff08] px-3 py-1">
            ChetMedia · chetmedia.com
          </span>
        </div>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card-panel p-4">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
              Содержание
            </p>
            <nav className="flex flex-col gap-1.5">
              {sections.map((section, index) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="rounded-xl px-3 py-2 text-sm text-[var(--muted)] transition hover:bg-[#ffffff0a] hover:text-white"
                >
                  <span className="mr-2 font-bold text-[var(--accent)]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {section.title}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        <div className="space-y-4">
          {sections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              className="card-panel scroll-mt-28 p-5 md:p-7"
            >
              <div className="mb-4 flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-xs font-black text-[var(--accent)]">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h2 className="font-logo text-xl font-bold md:text-2xl">{section.title}</h2>
              </div>
              <div className="legal-prose space-y-3 text-sm leading-relaxed text-[var(--muted-2)] md:text-[15px]">
                {section.content}
              </div>
            </section>
          ))}

          <div className="card-panel border-[var(--accent)]/25 bg-[var(--accent-soft)] p-5 text-sm text-[var(--muted-2)]">
            <p className="font-semibold text-white">Нужна помощь?</p>
            <p className="mt-2">
              По вопросам сервиса и жалоб пишите на{" "}
              <a
                href="mailto:support@chetmedia.com"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                support@chetmedia.com
              </a>
              {" · "}
              Discord:{" "}
              <a
                href="https://discord.gg/cheterin"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                discord.gg/cheterin
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegalAdminBlock({ compact = false }: { compact?: boolean }) {
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[#ffffff06] p-4 md:p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
        Администрация сайта
      </p>
      <p className="mt-2 font-semibold text-white">«CHETERIN GROUP»</p>
      <LegalList
        items={[
          "Email: nanda@chetmedia.com",
          "DMCA: dmca@chetmedia.com",
          "Telegram: @nanda070",
          "Discord: nandak070",
          "Телефон: +41-77-259-9608",
          ...(compact ? [] : ["Общая поддержка: support@chetmedia.com"]),
        ]}
      />
    </div>
  );
}

export function LegalList({ items }: { items: string[] }) {
  return (
    <ul className="mt-1 space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
