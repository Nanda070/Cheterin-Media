import Link from "next/link";
import { AdultContentBlocked } from "@/components/adult-content-blocked";
import { HentaiGrid } from "@/components/hentai-card";
import { getCurrentUser } from "@/lib/auth/session";
import {
  checkHanimeHealth,
  fetchHanimeByTag,
  fetchHanimeTags,
  fetchHanimeTrending,
  searchHanime,
  type HanimeCard,
  type HanimeTimeWindow,
} from "@/lib/hanime/client";

export const metadata = {
  title: "18+ · Хентай",
  robots: { index: false, follow: false },
};

const TIMES: { id: HanimeTimeWindow; label: string }[] = [
  { id: "day", label: "День" },
  { id: "week", label: "Неделя" },
  { id: "month", label: "Месяц" },
  { id: "3_month", label: "3 мес." },
  { id: "year", label: "Год" },
];

function buildHref(opts: {
  q?: string;
  tag?: string;
  time?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (opts.q) sp.set("q", opts.q);
  if (opts.tag) sp.set("tag", opts.tag);
  if (opts.time && opts.time !== "week") sp.set("time", opts.time);
  if (opts.page && opts.page > 0) sp.set("page", String(opts.page));
  const qs = sp.toString();
  return qs ? `/hentai?${qs}` : "/hentai";
}

export default async function HentaiCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    tag?: string;
    time?: string;
    page?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user?.canViewAdult) {
    return <AdultContentBlocked />;
  }

  const params = await searchParams;
  const query = params.q?.trim() || "";
  const tag = params.tag?.trim() || "";
  const timeRaw = params.time?.trim() || "week";
  const time = (
    TIMES.some((t) => t.id === timeRaw) ? timeRaw : "week"
  ) as HanimeTimeWindow;
  const page = Math.max(0, Number(params.page) || 0);

  const healthy = await checkHanimeHealth();
  let items: HanimeCard[] = [];
  let tags: Awaited<ReturnType<typeof fetchHanimeTags>> = [];

  if (healthy) {
    tags = await fetchHanimeTags();
    if (query) {
      items = await searchHanime(query, page);
    } else if (tag) {
      items = await fetchHanimeByTag(tag, page);
    } else {
      items = await fetchHanimeTrending(time, page);
    }
  }

  const popularTags = tags.slice(0, 24);

  return (
    <div className="page-wrap py-8 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--danger)]">
            18+
          </p>
          <h1 className="mt-2 font-logo text-3xl font-black md:text-4xl">
            Хентай
          </h1>
          <p className="mt-2 max-w-xl text-sm text-[var(--muted-2)]">
            Отдельный каталог через hanime-api. Не связан с жанром «Хентай» в
            AniLibria — доступ тот же: флаг 18+ у аккаунта.
          </p>
        </div>
        <Link href="/catalog?genre=%D0%A5%D0%B5%D0%BD%D1%82%D0%B0%D0%B9" className="btn btn-ghost text-sm">
          AniLibria · Хентай
        </Link>
      </div>

      {!healthy ? (
        <p className="mt-8 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--muted-2)]">
          Мост hanime недоступен. Запустите{" "}
          <code className="text-[var(--foreground)]">services/hanime</code> и
          проверьте{" "}
          <code className="text-[var(--foreground)]">HANIME_API_URL</code>.
        </p>
      ) : null}

      <form className="mt-8 flex flex-wrap gap-2" action="/hentai" method="get">
        {tag ? <input type="hidden" name="tag" value={tag} /> : null}
        {!query && !tag ? (
          <input type="hidden" name="time" value={time} />
        ) : null}
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Поиск тайтлов…"
          className="min-w-[12rem] flex-1 rounded-xl border border-[var(--card-border)] bg-[var(--background-second)] px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]/50"
        />
        <button type="submit" className="btn btn-primary px-5 py-2.5 text-sm">
          Найти
        </button>
      </form>

      {!query ? (
        <div className="mt-6 flex flex-wrap gap-2">
          {TIMES.map((t) => (
            <Link
              key={t.id}
              href={buildHref({ tag, time: t.id })}
              className={
                !tag && time === t.id
                  ? "rounded-full border border-[var(--accent)]/45 bg-[var(--accent)]/15 px-3 py-1 text-xs font-semibold text-white"
                  : "rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted)] hover:text-white"
              }
            >
              {t.label}
            </Link>
          ))}
        </div>
      ) : null}

      {popularTags.length ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href={buildHref({ time })}
            className={
              !tag
                ? "rounded-full border border-[var(--accent)]/45 bg-[var(--accent)]/15 px-3 py-1 text-xs font-semibold"
                : "rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted)]"
            }
          >
            Все
          </Link>
          {popularTags.map((t) => (
            <Link
              key={t.text}
              href={buildHref({ tag: t.text })}
              className={
                tag === t.text
                  ? "rounded-full border border-[var(--accent)]/45 bg-[var(--accent)]/15 px-3 py-1 text-xs font-semibold"
                  : "rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted)] hover:text-white"
              }
            >
              {t.text}
            </Link>
          ))}
        </div>
      ) : null}

      <div className="mt-8">
        <HentaiGrid
          items={items}
          empty={
            healthy
              ? "Ничего не найдено"
              : "Каталог недоступен — мост не запущен"
          }
        />
      </div>

      <div className="mt-8 flex items-center justify-between gap-3">
        {page > 0 ? (
          <Link
            href={buildHref({
              q: query || undefined,
              tag: tag || undefined,
              time,
              page: page - 1,
            })}
            className="btn btn-ghost"
          >
            Назад
          </Link>
        ) : (
          <span />
        )}
        {items.length >= 12 ? (
          <Link
            href={buildHref({
              q: query || undefined,
              tag: tag || undefined,
              time,
              page: page + 1,
            })}
            className="btn btn-ghost"
          >
            Дальше
          </Link>
        ) : null}
      </div>
    </div>
  );
}
