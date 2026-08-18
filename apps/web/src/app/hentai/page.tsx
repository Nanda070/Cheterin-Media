import Link from "next/link";
import { AdultContentBlocked } from "@/components/adult-content-blocked";
import { FeatureDisabled } from "@/components/feature-disabled";
import {
  HentaiGrid,
  type HentaiFeedItem,
} from "@/components/hentai-card";
import {
  anicliToAnime,
  fetchUnifiedSearch,
} from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";
import {
  ADULT_GENRE_LABEL,
  isAdultAnime,
} from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { isFeatureEnabled } from "@/lib/features/flags";
import {
  formatHanimeViews,
  loadHanimeSection,
  type HanimeTimeWindow,
} from "@/lib/hanime/client";
import {
  animePoster,
  animeSlug,
  animeTitle,
  type ShikimoriAnime,
} from "@/lib/shikimori/types";
import { preferFullSizePoster } from "@/lib/media";

export const metadata = {
  title: "18+ · Хентай",
  robots: { index: false, follow: false },
};

const AL_PAGE_SIZE = 36;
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

function alToFeedItem(anime: ShikimoriAnime): HentaiFeedItem {
  const slug = animeSlug(anime);
  const score =
    anime.score != null && Number.isFinite(Number(anime.score))
      ? `★ ${Number(anime.score).toFixed(1)}`
      : null;
  return {
    key: `al-${anime.id}`,
    name: animeTitle(anime),
    href: `/anime/${slug}`,
    cover_url: preferFullSizePoster(animePoster(anime)),
    meta: score,
    source: "anilibria",
  };
}

async function fetchAlHentai(opts: {
  query: string;
  page: number;
}): Promise<{ items: HentaiFeedItem[]; hasMore: boolean }> {
  const page1 = opts.page + 1;
  if (opts.query) {
    const unified = await fetchUnifiedSearch(opts.query, AL_PAGE_SIZE, {
      genre: ADULT_GENRE_LABEL,
    });
    let anime = unified.map(anicliToAnime).filter(isAdultAnime);
    if (!anime.length) {
      const { results } = await fetchUnifiedCatalog({
        page: page1,
        limit: AL_PAGE_SIZE,
        q: opts.query,
        genre: ADULT_GENRE_LABEL,
      });
      anime = results.map(anicliToAnime).filter(isAdultAnime);
    }
    return {
      items: anime.map(alToFeedItem),
      hasMore: anime.length >= AL_PAGE_SIZE,
    };
  }

  const { results, meta } = await fetchUnifiedCatalog({
    page: page1,
    limit: AL_PAGE_SIZE,
    genre: ADULT_GENRE_LABEL,
    sort: "popular",
    order: "desc",
  });
  const anime = results.map(anicliToAnime).filter(isAdultAnime);
  const total = (meta as { total?: number } | undefined)?.total;
  const hasMore =
    typeof total === "number"
      ? page1 * AL_PAGE_SIZE < total
      : anime.length >= AL_PAGE_SIZE;
  return { items: anime.map(alToFeedItem), hasMore };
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
  if (!isFeatureEnabled("hanime")) {
    return <FeatureDisabled label="18+ каталог" />;
  }

  const user = await getCurrentUser();
  if (!user?.canViewAdult) {
    return <AdultContentBlocked />;
  }

  const params = await searchParams;
  const query = params.q?.trim() || "";
  const tagRaw = params.tag?.trim() || "";
  const timeRaw = params.time?.trim() || "week";
  const time = (
    TIMES.some((t) => t.id === timeRaw) ? timeRaw : "week"
  ) as HanimeTimeWindow;
  const page = Math.max(0, Number(params.page) || 0);

  // Health is soft: list/tags still run if /health is flaky or times out.
  const [alResult, hanime] = await Promise.all([
    fetchAlHentai({ query, page }),
    loadHanimeSection({ query, tag: tagRaw, time, page }),
  ]);

  // Mix extra catalog when the bridge has a playable source.
  // HentaiMama: show list whenever the bridge answers (per-title resolve).
  // Legacy hanime.tv: only when handshake probe is ok.
  const hanimeStreamsOk =
    hanime.status.catalogSource === "hentaimama"
      ? hanime.cards.length > 0 || hanime.status.healthy
      : hanime.status.streamsOk === true;
  const showTimeWindows = hanime.status.catalogSource === "hanime";
  const tag = hanimeStreamsOk ? tagRaw : "";
  const skipAl = Boolean(tag);
  const alItems = skipAl ? [] : alResult.items;

  const hanimeItems: HentaiFeedItem[] = hanimeStreamsOk
    ? hanime.cards.map((item) => ({
        key: `h-${item.id}-${item.slug}`,
        name: item.name,
        href: `/hentai/${encodeURIComponent(item.slug)}`,
        cover_url: item.cover_url,
        meta: formatHanimeViews(item.views),
        source: "hanime" as const,
      }))
    : [];

  const hanimeUp =
    hanime.status.healthy ||
    hanimeItems.length > 0 ||
    (hanimeStreamsOk && hanime.tags.length > 0);
  const popularTags = hanimeStreamsOk ? hanime.tags.slice(0, 24) : [];
  const showAdminDiag = Boolean(user.isAdmin && !hanime.status.healthy);

  // Combined grid: AL first, then hanime only when streams work.
  const feed = [...alItems, ...hanimeItems];
  const hasMore =
    (!skipAl && alResult.hasMore) || hanimeItems.length >= 12;

  const emptyMessage = (() => {
    if (query || tag) return "Ничего не найдено";
    if (!feed.length && !hanimeUp) {
      return "Пока нет доступных тайтлов. Загляните позже.";
    }
    return "Ничего не найдено";
  })();

  return (
    <div className="page-wrap py-8 md:py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--danger)]">
          18+
        </p>
        <h1 className="mt-2 font-logo text-3xl font-black md:text-4xl">
          Хентай
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--muted-2)]">
          Каталог 18+: озвучка AniLibria и прямые потоки. Доступ только по
          флагу аккаунта.
        </p>
      </div>

      {!hanimeUp && alItems.length > 0 ? (
        <p className="mt-6 text-sm text-[var(--muted)]">
          Часть каталога временно недоступна — показаны доступные тайтлы.
        </p>
      ) : null}

      {showAdminDiag ? (
        <p className="mt-4 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-xs text-[var(--muted-2)]">
          <span className="font-semibold text-[var(--danger)]">admin</span>
          {" · "}
          hanime bridge unreachable at{" "}
          <code className="text-[var(--foreground)]">
            {hanime.status.baseUrl}
          </code>
          {hanime.status.error ? (
            <>
              {" — "}
              <code className="text-[var(--foreground)]">
                {hanime.status.error}
              </code>
            </>
          ) : null}
          . Check{" "}
          <code className="text-[var(--foreground)]">
            systemctl status chetmedia-hanime
          </code>
          ,{" "}
          <code className="text-[var(--foreground)]">
            systemctl show chetmedia-web -p EnvironmentFiles
          </code>{" "}
          (<code className="text-[var(--foreground)]">HANIME_API_URL</code> in
          that <code className="text-[var(--foreground)]">.env.local</code>), then
          restart{" "}
          <code className="text-[var(--foreground)]">chetmedia-web</code>.
          {" "}
          <code className="text-[var(--foreground)]">ECONNREFUSED</code> = bridge
          down/wrong port; other causes may be timeout or bad EnvironmentFile path.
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

      {!query && hanimeStreamsOk && showTimeWindows ? (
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
        <HentaiGrid items={feed} empty={emptyMessage} />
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
        {hasMore ? (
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
