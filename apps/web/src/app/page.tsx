import { AnimeCarousel } from "@/components/anime-carousel";
import { CarouselRail } from "@/components/carousel-rail";
import { ContinueWatching } from "@/components/continue-watching";
import { WeeklyChallengeCard } from "@/components/weekly-challenge-card";
import { FriendsWatchingRail } from "@/components/friends-watching-rail";
import { GuestMerge } from "@/components/guest-merge";
import { HeroCarousel } from "@/components/hero-carousel";
import {
  anicliToAnime,
  anilibriaSlug,
  fetchAnicliOngoing,
} from "@/lib/anicli/client";
import { loadPersonalRecommendations } from "@/lib/anime/personal-recommendations";
import { getCurrentUser } from "@/lib/auth/session";
import { loadBecauseShelf } from "@/lib/catalog/because";
import { listUpcomingDrops } from "@/lib/drops/lifecycle";
import { getUserStreak } from "@/lib/streaks/record";
import { collapseSearchFranchises } from "@/lib/search/franchise-collapse";
import {
  FRANCHISE_COLLAPSE_COOKIE,
  resolveSearchFranchiseCollapse,
} from "@/lib/search/franchise-pref";
import {
  fetchOngoingAnime,
  fetchPopularAnime,
  fetchTopAnime,
} from "@/lib/shikimori/client";
import { animePoster, animeSlug } from "@/lib/shikimori/types";
import { cookies } from "next/headers";
import Link from "next/link";

import { posterSrc } from "@/lib/media";
export default async function HomePage() {
  // Session + ongoing in parallel — don't serialize before rails.
  const [user, ongoingRaw, cookieStore] = await Promise.all([
    getCurrentUser(),
    fetchAnicliOngoing(),
    cookies(),
  ]);
  const ongoing = ongoingRaw;
  const catalog = ongoing.map(anicliToAnime);

  // Skip Shikimori popular when AniLibria ongoing is available (hero/season fallback only).
  // Avoid enrichAnicliBackdrops N+1 /release calls — hero already falls back to posters.
  const [popularShiki, shikiOngoing, topShiki, personal, upcomingDrops, streak, because] =
    await Promise.all([
      catalog.length
        ? Promise.resolve([])
        : fetchPopularAnime(24),
      // AniLibria can be IP-blocked; keep "this week" populated from Shikimori.
      catalog.length ? Promise.resolve([]) : fetchOngoingAnime(24),
      fetchTopAnime(18),
      loadPersonalRecommendations(user?.id, { limit: 18 }),
      Promise.resolve(listUpcomingDrops(3)),
      user ? Promise.resolve(getUserStreak(user.id)) : Promise.resolve(null),
      user
        ? Promise.resolve(
            loadBecauseShelf({
              userId: user.id,
              hideCompleted: Boolean(user.hideCompletedCatalog),
              limit: 18,
            }),
          )
        : Promise.resolve(null),
    ]);

  const heroItems = (catalog.length ? catalog : popularShiki).slice(0, 8);
  const seasonItems = (catalog.length ? catalog : popularShiki).slice(0, 18);
  let topItems = topShiki.length ? topShiki.slice(0, 18) : catalog.slice(0, 18);
  const collapseTop = resolveSearchFranchiseCollapse({
    userCollapse: user ? user.searchFranchiseCollapse : null,
    cookieValue: cookieStore.get(FRANCHISE_COLLAPSE_COOKIE)?.value,
  });
  if (collapseTop && topItems.length) {
    const original = topItems;
    try {
      const collapsed = collapseSearchFranchises(
        topItems.map((a) => ({
          slug: animeSlug(a),
          title: a.russian || a.name || "Anime",
          titleEn: a.name || null,
          poster: animePoster(a),
        })),
        true,
      );
      const bySlug = new Map(topItems.map((a) => [animeSlug(a), a]));
      const mapped = collapsed
        .map((c) => bySlug.get(c.slug))
        .filter((x): x is (typeof topItems)[number] => Boolean(x));
      // Never empty the top rail because of collapse remapping.
      if (mapped.length) topItems = mapped;
      else topItems = original;
    } catch {
      topItems = original;
    }
  }
  const recommendItems =
    personal.items.length > 0
      ? personal.items
      : (topItems.length ? topItems : seasonItems).slice(0, 18);

  const todayName = new Date().toLocaleDateString("ru-RU", { weekday: "long" });
  const todayKey = (() => {
    const d = new Date().getDay();
    return d === 0 ? 7 : d;
  })();
  const todayOut = ongoing
    .filter((item) => Number(item.publish_day?.value || 0) === todayKey)
    .slice(0, 16);

  return (
    <>
      <GuestMerge enabled={Boolean(user)} />
      <HeroCarousel items={heroItems} />
      <WeeklyChallengeCard />
      <ContinueWatching />
      {user && streak && streak.currentStreak > 0 ? (
        <section className="page-wrap mt-6">
          <p className="text-sm text-[var(--muted)]">
            Серия просмотра:{" "}
            <span className="font-semibold text-[var(--accent)]">
              {streak.currentStreak}{" "}
              {streak.currentStreak === 1
                ? "день"
                : streak.currentStreak < 5
                  ? "дня"
                  : "дней"}
            </span>
            {streak.longestStreak > streak.currentStreak
              ? ` · рекорд ${streak.longestStreak}`
              : null}
          </p>
        </section>
      ) : null}
      {upcomingDrops.length ? (
        <section className="page-wrap mt-8">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="section-title">
                <span className="section-bar" />
                Drop Night
              </h2>
              <p className="section-sub">Общий старт серии — заходи в T=0</p>
            </div>
            <Link
              href="/drop"
              className="text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              Все дропы
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {upcomingDrops.map((d) => (
              <Link
                key={d.id}
                href={`/drop/${d.publicId}`}
                className="rounded-2xl border border-white/[.07] bg-[var(--card)] p-4 transition hover:border-[var(--accent)]/40"
              >
                <p className="text-xs uppercase tracking-wide text-[var(--accent)]">
                  {d.status === "live" ? "Сейчас" : "Скоро"}
                </p>
                <p className="mt-1 truncate font-semibold">{d.title}</p>
                <p className="text-sm text-[var(--muted)]">серия {d.episode}</p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      {user ? <FriendsWatchingRail /> : null}

      {because && because.items.length ? (
        <AnimeCarousel
          title={`Потому что «${because.becauseOf.title}»`}
          subtitle={
            because.reasonGenres.length
              ? `Общие жанры: ${because.reasonGenres.join(", ")}`
              : "Похожие жанры из вашего завершённого тайтла"
          }
          items={because.items.map((row) => row.anime)}
        />
      ) : null}

      <section className="page-wrap mt-10 md:mt-12">
        <div className="mb-2 flex items-end justify-between gap-3">
          <div>
            <h2 className="section-title">
              <span className="section-bar" />
              Сегодня выйдет
            </h2>
            <p className="section-sub capitalize">{todayName} · онгоинги AniLibria</p>
          </div>
          <Link href="/schedule" className="text-sm font-semibold text-[var(--accent)] hover:underline">
            Расписание
          </Link>
        </div>
        <CarouselRail ariaLabel="Сегодня выйдет">
          {(todayOut.length ? todayOut : ongoing.slice(0, 16)).map((item) => {
            const slug = anilibriaSlug(item);
            return (
              <Link key={item.id} href={`/anime/${slug}`} className="anime-card">
                <div className="anime-card-poster-wrapper">
                  {item.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={posterSrc(item.poster)}
                      alt=""
                      className="anime-card-poster"
                      loading="lazy"
                    />
                  ) : null}
                  <div className="anime-card-score">онгоинг</div>
                </div>
                <p className="anime-card-title">{item.title}</p>
              </Link>
            );
          })}
          {!ongoing.length ? (
            <div className="card-panel min-w-[16rem] shrink-0 p-5 text-sm text-[var(--muted)]">
              Сервис видео временно недоступен
            </div>
          ) : null}
        </CarouselRail>
      </section>

      {!ongoing.length && shikiOngoing.length ? (
        <AnimeCarousel
          title="На этой неделе"
          subtitle="Онгоинги сезона (Shikimori)"
          items={shikiOngoing}
        />
      ) : (
        <section className="page-wrap mt-10 md:mt-12">
          <div className="mb-2 flex items-end justify-between gap-3">
            <div>
              <h2 className="section-title">
                <span className="section-bar" />
                На этой неделе
              </h2>
              <p className="section-sub">Все онгоинги сезона</p>
            </div>
            <Link href="/schedule" className="text-sm font-semibold text-[var(--accent)] hover:underline">
              Расписание
            </Link>
          </div>
          <CarouselRail ariaLabel="На этой неделе">
            {ongoing.slice(0, 24).map((item) => {
              const slug = anilibriaSlug(item);
              return (
                <Link key={`week-${item.id}`} href={`/anime/${slug}`} className="anime-card">
                  <div className="anime-card-poster-wrapper">
                    {item.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={posterSrc(item.poster)}
                        alt=""
                        className="anime-card-poster"
                        loading="lazy"
                      />
                    ) : null}
                    <div className="anime-card-score">онгоинг</div>
                  </div>
                  <p className="anime-card-title">{item.title}</p>
                </Link>
              );
            })}
            {!ongoing.length ? (
              <div className="card-panel min-w-[16rem] shrink-0 p-5 text-sm text-[var(--muted)]">
                Сервис видео временно недоступен
              </div>
            ) : null}
          </CarouselRail>
        </section>
      )}

      <AnimeCarousel
        title="Онгоинги сезона"
        subtitle="Каталог онгоингов"
        items={seasonItems}
      />

      <AnimeCarousel
        title={personal.personalized ? "По твоему вкусу" : "Рекомендуем"}
        subtitle={
          personal.personalized
            ? "Из ваших списков и истории просмотра"
            : "Популярное из каталога"
        }
        items={recommendItems}
      />

      <AnimeCarousel
        title="Популярные новинки"
        subtitle={topShiki.length ? "Топ рейтинга (Shikimori)" : "Онгоинги AniLibria"}
        items={topItems}
      />
    </>
  );
}
