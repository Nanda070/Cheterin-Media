import { AnimeGrid } from "@/components/anime-grid";
import { anicliToAnime, fetchUnifiedSearch } from "@/lib/anicli/client";
import { filterAdultAnime } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { searchAnime } from "@/lib/shikimori/client";

export const metadata = { title: "Поиск" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getCurrentUser();
  const allowAdult = Boolean(user?.canViewAdult);
  const { q } = await searchParams;
  const query = q?.trim();

  let items: Awaited<ReturnType<typeof searchAnime>> = [];

  if (query) {
    const unified = await fetchUnifiedSearch(query, 42);
    items = filterAdultAnime(unified.map(anicliToAnime), allowAdult);
    if (!items.length) {
      items = filterAdultAnime(await searchAnime(query, 42), allowAdult);
    }
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="font-logo text-3xl font-black md:text-4xl">Поиск</h1>
      <form className="mt-5 max-w-xl">
        <label className="search-pill">
          <input
            name="q"
            defaultValue={q || ""}
            placeholder="Название на русском или английском"
            autoFocus
          />
        </label>
      </form>
      <div className="mt-8">
        {query ? (
          <AnimeGrid items={items} empty="Ничего не найдено" />
        ) : (
          <p className="text-[var(--muted)]">Введи запрос — работает без входа.</p>
        )}
      </div>
    </div>
  );
}
