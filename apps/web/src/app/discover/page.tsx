import Link from "next/link";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { curatedCollections, rooms } from "@/lib/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { EveningSlotPicker } from "@/components/evening-slot-picker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Подборки и вечер" };

function totalMinutes(card: {
  episodes?: number;
  episode_duration?: number;
  is_ongoing?: boolean;
}) {
  const eps = Number(card.episodes || 12) || 12;
  const mins = Number(card.episode_duration || 24) || 24;
  return eps * mins;
}

export default async function DiscoverHubPage({
  searchParams,
}: {
  searchParams: Promise<{ slot?: string }>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const slotParam = Number(sp.slot);
  const slot =
    slotParam === 45 || slotParam === 90 || slotParam === 180
      ? slotParam
      : user?.eveningSlotMin === 45 || user?.eveningSlotMin === 90 || user?.eveningSlotMin === 180
        ? user.eveningSlotMin
        : 180;
  const excludeOngoing = Boolean(user?.eveningExcludeOngoing);

  const snap = readCatalogSnapshot();
  const evening = (snap?.results || [])
    .filter((c) => {
      if (excludeOngoing && Boolean(c.is_ongoing)) return false;
      return totalMinutes(c as { episodes?: number; episode_duration?: number }) <= slot;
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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Досмотреть за вечер</h2>
            <p className="text-sm text-[var(--muted)]">
              Слоты 45 / 90 / 180 мин
              {excludeOngoing ? " · без онгоингов" : ""} · по snapshot runtime.
            </p>
          </div>
          <EveningSlotPicker current={slot} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {evening.map((c) => {
            const slug = String(c.slug || c.id || "");
            const title = String(c.title || c.title_en || slug);
            const mins = totalMinutes(c as { episodes?: number; episode_duration?: number });
            return (
              <Link
                key={slug}
                href={`/anime/${slug}`}
                className="rounded-2xl border border-white/10 bg-white/[.03] p-3 hover:border-[var(--accent)]/40"
              >
                <div className="font-medium">{title}</div>
                <div className="text-xs text-[var(--muted)]">
                  {(c as { episodes?: number }).episodes || "?"} эп. · ~{mins} мин
                </div>
              </Link>
            );
          })}
          {!evening.length ? (
            <p className="text-sm text-[var(--muted)]">Ничего не подошло под слот — смените фильтр.</p>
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
    </main>
  );
}
