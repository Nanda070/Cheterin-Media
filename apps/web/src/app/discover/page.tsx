import Link from "next/link";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { curatedCollections, rooms } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Подборки и вечер" };

export default async function DiscoverHubPage() {
  const snap = readCatalogSnapshot();
  const evening = (snap?.results || [])
    .filter((c) => {
      const eps = Number((c as { episodes?: number }).episodes || 12) || 12;
      const mins = 24;
      return eps * mins <= 180;
    })
    .slice(0, 12);

  const collections = getDb()
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.published, true))
    .orderBy(desc(curatedCollections.updatedAt))
    .limit(8)
    .all();

  const clubs = getDb()
    .select()
    .from(rooms)
    .where(and(eq(rooms.isClub, true), eq(rooms.clubListed, true)))
    .limit(8)
    .all();

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 space-y-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Открытия</h1>
        <p className="mt-2 text-[var(--muted)]">
          Вечерний марафон, подборки ChetMedia, club-расписание и фильтры провайдеров.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Успеть за вечер</h2>
        <p className="text-sm text-[var(--muted)]">Тайтлы с суммарным хронометражем ≈ до 3 часов.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {evening.map((c) => {
            const slug = String(c.slug || c.id || "");
            const title = String(c.title || c.title_en || slug);
            return (
              <Link
                key={slug}
                href={`/anime/${slug}`}
                className="rounded-2xl border border-white/10 bg-white/[.03] p-3 hover:border-[var(--accent)]/40"
              >
                <div className="font-medium">{title}</div>
                <div className="text-xs text-[var(--muted)]">
                  {(c as { episodes?: number }).episodes || "?"} эп.
                </div>
              </Link>
            );
          })}
          {!evening.length ? (
            <p className="text-sm text-[var(--muted)]">Каталог ещё пуст.</p>
          ) : null}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Подборки ChetMedia</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {collections.map((col) => (
            <Link
              key={col.slug}
              href={`/collections/${col.slug}`}
              className="rounded-2xl border border-white/10 bg-white/[.03] p-4"
            >
              <div className="font-semibold">{col.title}</div>
              {col.description ? (
                <p className="mt-1 text-sm text-[var(--muted)]">{col.description}</p>
              ) : null}
            </Link>
          ))}
          {!collections.length ? (
            <p className="text-sm text-[var(--muted)]">Скоро появятся редакционные подборки.</p>
          ) : null}
        </div>
        <p className="text-xs text-[var(--muted)]">
          API: <code>/api/catalog/discover?provider=both</code>,{" "}
          <code>?evening=1</code>, <code>?similar=slug&amp;len=shorter</code>
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Club-комнаты</h2>
          <Link href="/clubs" className="text-sm text-[var(--accent)]">
            Все →
          </Link>
        </div>
        <ul className="space-y-2">
          {clubs.map((r) => (
            <li key={r.code}>
              <Link href={`/room/${r.code}`} className="text-[var(--accent)] hover:underline">
                {r.clubFranchise || r.title}
              </Link>
              {r.clubSchedule ? (
                <span className="ml-2 text-sm text-[var(--muted)]">{r.clubSchedule}</span>
              ) : null}
            </li>
          ))}
          {!clubs.length ? (
            <li className="text-sm text-[var(--muted)]">Пока нет опубликованных клубов.</li>
          ) : null}
        </ul>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 text-sm text-[var(--muted)]">
        Фильтры: AniLibria / Kodik / оба —{" "}
        <Link href="/api/catalog/discover?provider=anilibria" className="text-[var(--accent)]">
          API
        </Link>
        . Полкa «потому что закончили» —{" "}
        <Link href="/api/catalog/because" className="text-[var(--accent)]">
          /api/catalog/because
        </Link>
        .
      </section>
    </main>
  );
}
