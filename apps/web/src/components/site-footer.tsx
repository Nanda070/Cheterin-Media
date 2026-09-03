import Link from "next/link";
import { DISCORD_INVITE } from "@/lib/utils";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-white/[.06] bg-[#080808] pb-[calc(2.5rem+3.75rem+env(safe-area-inset-bottom))] pt-10 md:py-10">
      <div className="page-wrap grid gap-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="font-logo text-2xl font-extrabold">
            Chet<span className="text-[var(--accent)]">Media</span>
          </p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--muted)]">
            Смотреть аниме онлайн бесплатно в хорошем качестве. Каталог, новинки и плеер — почти всё
            доступно без регистрации.
          </p>
        </div>
        <div className="flex flex-col gap-2 text-sm text-[var(--muted)]">
          <Link href="/catalog" className="hover:text-white">
            Каталог
          </Link>
          <Link href="/top" className="hover:text-white">
            Топ
          </Link>
          <Link href="/schedule" className="hover:text-white">
            Расписание
          </Link>
          <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer" className="hover:text-white">
            Discord
          </a>
          <Link href="/status" className="hover:text-white">
            Статус
          </Link>
        </div>
        <div className="flex flex-col gap-2 text-sm text-[var(--muted)]">
          <Link href="/authors" className="hover:text-white">
            Авторы
          </Link>
          <Link href="/devblog" className="hover:text-white">
            Devblog
          </Link>
          <Link href="/legal/terms" className="hover:text-white">
            Условия
          </Link>
          <Link href="/legal/privacy" className="hover:text-white">
            Конфиденциальность
          </Link>
          <Link href="/legal/community" className="hover:text-white">
            Правила
          </Link>
          <Link href="/legal/attribution" className="hover:text-white">
            Источники
          </Link>
          <Link href="/legal/dmca" className="hover:text-white">
            DMCA
          </Link>
        </div>
      </div>
      <div className="page-wrap mt-8 text-xs text-[var(--muted)]">
        © {new Date().getFullYear()} ChetMedia
      </div>
    </footer>
  );
}
