import { AnimeGrid } from "@/components/anime-grid";
import { SearchRecent } from "@/components/search-recent";
import { anicliToAnime } from "@/lib/anicli/client";
import { filterAdultAnime } from "@/lib/anime/adult";
import { getCurrentUser } from "@/lib/auth/session";
import { searchCatalogFast } from "@/lib/catalog/search";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

export const metadata = { title: "Поиск" };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; studio?: string }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const query = params.q?.trim();
  const studio = params.studio?.trim();

  let items: ShikimoriAnime[] = [];

  if (query) {
    const unified = await searchCatalogFast(query, 48);
    let mapped = filterAdultAnime(unified.map(anicliToAnime), false);
    if (studio) {
      const s = studio.toLowerCase();
      mapped = mapped.filter((a) => {
        const blob = `${a.name || ""} ${a.russian || ""} ${(a.genres || []).map((g) => g.russian || g.name).join(" ")}`.toLowerCase();
        return blob.includes(s);
      });
    }
    items = mapped;
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="font-logo text-3xl font-black md:text-4xl">Поиск</h1>
      <form className="mt-5 max-w-xl space-y-3" action="/search" method="get">
        <label className="search-pill">
          <input
            name="q"
            defaultValue={query || ""}
            placeholder="Название, опечатки ок · алиасы (jjk, aot…)"
            autoFocus
          />
        </label>
        <label className="block text-sm text-[var(--muted)]">
          Студия / подсказка (опционально)
          <input
            name="studio"
            defaultValue={studio || ""}
            className="input mt-1 w-full"
            placeholder="Напр. Madhouse"
          />
        </label>
      </form>

      <SearchRecent loggedIn={Boolean(user)} />

      <div className="mt-8">
        {query ? (
          <AnimeGrid items={items} empty="Ничего не найдено" />
        ) : (
          <p className="text-[var(--muted)]">
            Введи запрос — работает без входа. Поддерживаются опечатки и короткие алиасы.
          </p>
        )}
      </div>
    </div>
  );
}
