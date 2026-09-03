import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists, stampCards, finishSparks } from "@/lib/db/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function WrappedPage({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { year: yearRaw } = await params;
  const year = Number(yearRaw);
  if (!Number.isFinite(year) || year < 2000 || year > 2100) redirect("/settings");
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const lists = getDb()
    .select()
    .from(userLists)
    .where(
      and(
        eq(userLists.userId, user.id),
        gte(userLists.updatedAt, start),
      ),
    )
    .all()
    .filter((r) => r.updatedAt < end);

  const completed = lists.filter((l) => l.status === "completed").length;
  const watching = lists.filter((l) => l.status === "watching").length;
  const eps = lists.reduce((s, l) => s + (l.episodesWatched || 0), 0);
  const stamps = getDb()
    .select()
    .from(stampCards)
    .where(eq(stampCards.userId, user.id))
    .all();
  const sparks = getDb()
    .select()
    .from(finishSparks)
    .where(eq(finishSparks.toUserId, user.id))
    .orderBy(desc(finishSparks.createdAt))
    .limit(10)
    .all();

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 space-y-8">
      <h1 className="text-3xl font-bold">Итоги {year}</h1>
      <p className="text-[var(--muted)]">
        Годовой wrapped для @{user.username} — не только месяц, а весь сезон жизни в списках.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Завершено" value={String(completed)} />
        <Stat label="В процессе" value={String(watching)} />
        <Stat label="Эпизодов отмечено" value={String(eps)} />
      </div>
      <section>
        <h2 className="font-semibold">Редкие штампы</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {stamps.map((s) => (
            <li
              key={s.id}
              className="rounded-lg bg-white/[.06] px-2 py-1 text-sm"
              title={s.rarity}
            >
              {s.stampId}
            </li>
          ))}
          {!stamps.length ? (
            <li className="text-sm text-[var(--muted)]">Пока нет штампов</li>
          ) : null}
        </ul>
      </section>
      <section>
        <h2 className="font-semibold">Искры от друзей</h2>
        <ul className="mt-2 space-y-1 text-sm text-[var(--muted)]">
          {sparks.map((s) => (
            <li key={s.id}>
              spark за {s.title || s.slug}
            </li>
          ))}
          {!sparks.length ? <li>Пока тихо</li> : null}
        </ul>
      </section>
      <Link href={`/u/${user.username}`} className="text-[var(--accent)]">
        ← К профилю
      </Link>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
      <div className="text-2xl font-bold text-[var(--accent)]">{value}</div>
      <div className="text-sm text-[var(--muted)]">{label}</div>
    </div>
  );
}
