import Link from "next/link";
import { redirect } from "next/navigation";
import { CatalogFilters } from "@/components/catalog-filters";
import { AnimeGrid } from "@/components/anime-grid";
import { anicliToAnime, fetchUnifiedSearch } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";
import {
  filterAdultAnime,
  filterAdultGenreMeta,
  isAdultGenreName,
} from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import {
  buildCatalogHref,
  type CatalogGenreMeta,
} from "@/lib/catalog-url";
import { searchAnime, type ShikimoriAnime } from "@/lib/shikimori/client";

export const metadata = {
  title: "Каталог",
};

const PAGE_SIZE = 36;
const VALID_SORTS = new Set(["rating", "year", "episodes", "title", "popular"]);

function parseGenres(raw?: string | string[]): string[] {
  const parts = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of parts) {
    for (const piece of String(chunk).split(",")) {
      const name = piece.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out;
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    page?: string;
    genre?: string | string[];
    sort?: string;
    order?: string;
  }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const allowAdult = Boolean(user?.canViewAdult);
  const { q, page: pageRaw, sort: sortRaw, order: orderRaw } = params;
  const selectedGenresRaw = parseGenres(params.genre);
  // Adult genre is only via /hentai — never as a catalog filter chip/URL.
  const requestedAdultGenre = selectedGenresRaw.some(isAdultGenreName);
  if (requestedAdultGenre && allowAdult) {
    redirect("/hentai");
  }
  const selectedGenres = selectedGenresRaw.filter((g) => !isAdultGenreName(g));
  const sort = sortRaw && VALID_SORTS.has(sortRaw) ? sortRaw : undefined;
  const order =
    orderRaw === "asc" || orderRaw === "desc"
      ? orderRaw
      : sort
        ? sort === "title"
          ? "asc"
          : "desc"
        : undefined;

  let items: ShikimoriAnime[] = [];
  let catalogTotal: number | undefined;
  let genreMeta: CatalogGenreMeta[] = [];
  const page = Math.max(1, Number(pageRaw) || 1);
  const query = q?.trim();
  const genreParam = selectedGenres.length ? selectedGenres.join(",") : undefined;

  // Live multi-source search when only ?q= (no filters) — preserve previous behavior.
  // With genre/sort, prefer cached unified catalog (server-side filter/sort).
  const useLiveSearch = Boolean(query) && !genreParam && !sort;

  if (useLiveSearch) {
    // Search + genre chips in parallel — chips come from warm browse cache.
    const [unified, genrePack] = await Promise.all([
      fetchUnifiedSearch(query!, 42),
      fetchUnifiedCatalog({ page: 1, limit: 1 }),
    ]);
    // Adult titles only on /hentai — never in public catalog listings.
    items = filterAdultAnime(unified.map(anicliToAnime), false);
    if (!items.length) {
      items = filterAdultAnime(await searchAnime(query!, 42), false);
    }
    const rawGenres = (genrePack.meta as { genres?: CatalogGenreMeta[] } | undefined)
      ?.genres;
    if (Array.isArray(rawGenres)) genreMeta = filterAdultGenreMeta(rawGenres);
  } else {
    const { results, meta } = await fetchUnifiedCatalog({
      page,
      limit: PAGE_SIZE,
      q: query,
      genre: genreParam,
      sort,
      order,
    });
    items = filterAdultAnime(results.map(anicliToAnime), false);
    const total = (meta as { total?: number } | undefined)?.total;
    if (typeof total === "number") catalogTotal = total;
    const rawGenres = (meta as { genres?: CatalogGenreMeta[] } | undefined)?.genres;
    if (Array.isArray(rawGenres)) genreMeta = filterAdultGenreMeta(rawGenres);
  }

  const hasNext =
    !useLiveSearch &&
    (typeof catalogTotal === "number"
      ? page * PAGE_SIZE < catalogTotal
      : items.length >= PAGE_SIZE);

  const pageHref = (p: number) =>
    buildCatalogHref({
      q: query,
      genre: selectedGenres,
      sort,
      order,
      page: p,
    });

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="font-logo text-3xl font-black md:text-4xl">Каталог</h1>
      <p className="mt-2 text-sm font-semibold text-white/45">
        Смотри без аккаунта
        {typeof catalogTotal === "number" ? `. Всего ${catalogTotal}` : ""}.
      </p>

      <CatalogFilters
        q={query}
        selectedGenres={selectedGenres}
        sort={sort}
        order={order}
        genres={genreMeta}
      />

      <div className="mt-8">
        <AnimeGrid
          items={items}
          empty={
            query || selectedGenres.length
              ? "Ничего не найдено по запросу"
              : "Bridge недоступен. Запусти python services/anicli/server.py"
          }
        />
      </div>
      {!useLiveSearch && (page > 1 || hasNext) ? (
        <div className="mt-8 flex items-center justify-center gap-3">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn btn-ghost text-sm font-bold">
              ← Назад
            </Link>
          ) : null}
          <span className="text-sm font-semibold text-white/40">
            стр. {page}
            {typeof catalogTotal === "number"
              ? ` / ${Math.max(1, Math.ceil(catalogTotal / PAGE_SIZE))}`
              : ""}
          </span>
          {hasNext ? (
            <Link href={pageHref(page + 1)} className="btn btn-ghost text-sm font-bold">
              Дальше →
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
