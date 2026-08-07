import { AnimeCarousel } from "@/components/anime-carousel";
import { CarouselRail } from "@/components/carousel-rail";
import { ContinueWatching } from "@/components/continue-watching";
import { FriendsWatchingRail } from "@/components/friends-watching-rail";
import { GuestMerge } from "@/components/guest-merge";
import { HeroCarousel } from "@/components/hero-carousel";
import {
  anicliToAnime,
  anilibriaSlug,
  fetchAnicliOngoing,
} from "@/lib/anicli/client";
import { filterAdultAnime, filterAdultCards } from "@/lib/anime/adult";
import { loadHomeRecommendations } from "@/lib/anime/recommendations";
import { getCurrentUser } from "@/lib/auth/session";
import { fetchPopularAnime, fetchTopAnime } from "@/lib/shikimori/client";
import Link from "next/link";

export default async function HomePage() {
  // Session + ongoing in parallel — don't serialize before rails.
  const [user, ongoingRaw] = await Promise.all([
    getCurrentUser(),
    fetchAnicliOngoing(),
  ]);
  // Adult titles live only under /hentai — keep home rails clean for everyone.
  const ongoing = filterAdultCards(ongoingRaw, false);
  const catalog = ongoing.map(anicliToAnime);

  // Skip Shikimori popular when AniLibria ongoing is available (hero/season fallback only).
  // Avoid enrichAnicliBackdrops N+1 /release calls — hero already falls back to posters.
  const [popularShiki, topShiki, recommended] = await Promise.all([
    catalog.length
      ? Promise.resolve([])
      : fetchPopularAnime(24).then((items) => filterAdultAnime(items, false)),
    fetchTopAnime(18).then((items) => filterAdultAnime(items, false)),
    loadHomeRecommendations(18, { allowAdult: false }),
  ]);

  const heroItems = (catalog.length ? catalog : popularShiki).slice(0, 8);
  const seasonItems = (catalog.length ? catalog : popularShiki).slice(0, 18);
  const topItems = topShiki.length ? topShiki.slice(0, 18) : catalog.slice(0, 18);
  const recommendItems =
    recommended.length > 0
      ? recommended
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
      <ContinueWatching />
      {user ? <FriendsWatchingRail /> : null}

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
                      src={item.poster}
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
                      src={item.poster}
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

      <AnimeCarousel
        title="Онгоинги сезона"
        subtitle="Каталог онгоингов"
        items={seasonItems}
      />

      <AnimeCarousel
        title="Рекомендуем"
        subtitle="Популярное из каталога"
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
