import { AnimeGrid } from "@/components/anime-grid";
import {
  anicliToAnime,
  fetchAnicliOngoing,
  fetchAnicliTop,
} from "@/lib/anicli/client";
import { filterAdultAnime } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { fetchTopAnime, type ShikimoriAnime } from "@/lib/shikimori/client";

export const metadata = { title: "Топ 100" };

const TOP_LIMIT = 100;

function mergeUnique(
  primary: ShikimoriAnime[],
  secondary: ShikimoriAnime[],
  limit: number,
): ShikimoriAnime[] {
  const out = [...primary];
  const seen = new Set(
    primary.map((a) => (a.name || a.russian || a.id).toLowerCase()),
  );
  for (const item of secondary) {
    if (out.length >= limit) break;
    const key = (item.name || item.russian || item.id).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.slice(0, limit);
}

export default async function TopPage() {
  const user = await getCurrentUser();
  const allowAdult = Boolean(user?.canViewAdult);
  let items: ShikimoriAnime[] = [];
  let subtitle = "Рейтинг AniLibria";

  const catalogTop = await fetchAnicliTop(TOP_LIMIT);
  if (catalogTop.length) {
    items = filterAdultAnime(catalogTop.map(anicliToAnime), allowAdult);
  }

  if (items.length < TOP_LIMIT) {
    const ongoing = await fetchAnicliOngoing();
    if (ongoing.length) {
      items = mergeUnique(
        items,
        filterAdultAnime(ongoing.map(anicliToAnime), allowAdult),
        TOP_LIMIT,
      );
      if (!catalogTop.length) subtitle = "Онгоинги AniLibria";
    }
  }

  if (items.length < TOP_LIMIT) {
    const shikiTop = filterAdultAnime(await fetchTopAnime(TOP_LIMIT), allowAdult);
    if (shikiTop.length) {
      if (!items.length) {
        items = shikiTop.slice(0, TOP_LIMIT);
        subtitle = "Рейтинг Shikimori (fallback)";
      } else {
        items = mergeUnique(items, shikiTop, TOP_LIMIT);
        subtitle =
          items.length > catalogTop.length
            ? "AniLibria · дополнено Shikimori"
            : subtitle;
      }
    }
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl md:!text-4xl">
        <span className="section-bar" />
        Топ 100
      </h1>
      <p className="section-sub">{subtitle}</p>
      <AnimeGrid
        items={items}
        showRanks
        empty="Сервис видео временно недоступен"
      />
    </div>
  );
}
