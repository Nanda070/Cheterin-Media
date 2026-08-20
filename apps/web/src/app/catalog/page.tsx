import Link from "next/link";
import { redirect } from "next/navigation";
import { CatalogFilters } from "@/components/catalog-filters";
import { VirtualAnimeGrid } from "@/components/virtual-anime-grid";
import { anicliToAnime } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";
import { searchCatalogFast } from "@/lib/catalog/search";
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
import { type ShikimoriAnime } from "@/lib/shikimori/client";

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
    season?: string;
    status?: string;
    studio?: string;
    hasPlayer?: string;
  }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const allowAdult = Boolean(user?.canViewAdult);
  const { q, page: pageRaw, sort: sortRaw, order: orderRaw, season, status, studio } = params;
  const hasPlayer = params.hasPlayer === "1" || params.hasPlayer === "true";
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

  // Snapshot / in-memory catalog search when only ?q= (no filters).
  const useLiveSearch =
    Boolean(query) && !genreParam && !sort && !status && !season && !studio && !hasPlayer;

  if (useLiveSearch) {
    const [unified, genrePack] = await Promise.all([
      searchCatalogFast(query!, 42),
      fetchUnifiedCatalog({ page: 1, limit: 1 }),
    ]);
    items = filterAdultAnime(unified.map(anicliToAnime), false);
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

  if (status === "ongoing") {
    items = items.filter((a) => a.status === "ongoing");
  } else if (status === "released") {
    items = items.filter((a) => a.status === "released" || a.status === "anons");
  }
  if (hasPlayer) {
    items = items.filter((a) => Array.isArray(a.providers) && a.providers.length > 0);
  }
  if (season?.trim()) {
    const needle = season.trim().toLowerCase();
    const yearMatch = needle.match(/\d{4}/);
    items = items.filter((a) => {
      const sy = (a.season || "").toLowerCase();
      if (yearMatch && sy.includes(yearMatch[0]!)) return true;
      return sy.includes(needle);
    });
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
      season,
      status,
      studio,
      hasPlayer: hasPlayer || undefined,
      page: p,
    });

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="catalog-copy-indent font-logo text-3xl font-black md:text-4xl">
        Каталог
      </h1>
      <p className="catalog-copy-indent mt-2 text-sm font-semibold text-white/45">
        Смотри без аккаунта
        {typeof catalogTotal === "number" ? `. Всего ${catalogTotal}` : ""}.
      </p>

      <CatalogFilters
        q={query}
        selectedGenres={selectedGenres}
        sort={sort}
        order={order}
        genres={genreMeta}
        status={status}
        season={season}
        hasPlayer={hasPlayer}
      />

      <div className="mt-8">
        <VirtualAnimeGrid
          items={items}
          empty={
            query || selectedGenres.length
              ? "Ничего не найдено по запросу"
              : "Bridge недоступен. Запусти python services/anicli/server.py"
          }
        />
      </div>
      {!useLiveSearch && (page > 1 || hasNext) ? (
        <nav
          className="catalog-pagination mt-8 flex items-center justify-center gap-3"
          aria-label="Страницы каталога"
        >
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
        </nav>
      ) : null}
    </div>
  );
}
