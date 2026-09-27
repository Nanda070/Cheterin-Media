import { TvCatalogGrid } from "@/components/tv/tv-catalog-grid";
import { anicliToAnime } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";

export const metadata = {
  title: "TV · Каталог",
};

const PAGE_SIZE = 30;

export default async function TvCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);

  const { results, meta } = await fetchUnifiedCatalog({
    page,
    limit: PAGE_SIZE,
    sort: "popular",
    order: "desc",
  });

  const animes = results.map(anicliToAnime);
  const total = (meta as { total?: number } | undefined)?.total;
  const hasMore =
    typeof total === "number"
      ? page * PAGE_SIZE < total
      : results.length >= PAGE_SIZE;

  return (
    <div>
      <div className="mb-8">
        <h1 className="font-logo text-4xl font-black tracking-tight md:text-5xl">
          Смотреть
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-[var(--muted)]">
          Крупный каталог под телевизор. Пультом выберите тайтл → серию → Play.
        </p>
      </div>

      {animes.length === 0 ? (
        <p className="text-xl text-[var(--muted)]">Каталог временно пуст.</p>
      ) : (
        <TvCatalogGrid items={animes} page={page} hasMore={hasMore} />
      )}
    </div>
  );
}
