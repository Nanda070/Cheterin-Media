import { eq } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { rooms } from "@/lib/db/schema";

export const metadata = { title: "Клубные комнаты" };

export default function ClubsPage() {
  const db = getDb();
  const clubs = db
    .select()
    .from(rooms)
    .all()
    .filter((r) => r.isClub && r.clubListed && !r.killReason)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  return (
    <div className="page-wrap py-10 md:py-14">
      <header className="mb-10">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Сообщество
        </p>
        <h1 className="font-logo mt-1 text-4xl font-black tracking-tight">Клубные комнаты</h1>
        <p className="mt-2 max-w-xl text-[var(--muted)]">
          Официальные watch party по франшизам — расписание и ссылки на комнаты.
        </p>
      </header>

      {clubs.length === 0 ? (
        <p className="text-[var(--muted)]">Публичных клубов пока нет.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {clubs.map((club) => (
            <li
              key={club.id}
              className="card-panel flex flex-col gap-3 p-5 transition hover:border-[var(--accent)]/40"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  {club.clubFranchise || "Клуб"}
                </p>
                <h2 className="font-logo mt-1 text-xl font-bold">{club.title}</h2>
                {club.clubSchedule ? (
                  <p className="mt-1 text-sm text-[var(--muted)]">{club.clubSchedule}</p>
                ) : null}
              </div>
              <p className="text-sm text-[var(--muted-2)]">
                Сейчас: эп. {club.episode} · код{" "}
                <span className="font-mono text-[var(--accent)]">{club.code}</span>
              </p>
              <Link
                href={`/room/${club.code}`}
                className="btn btn-primary !rounded-xl mt-auto self-start text-sm"
              >
                Войти в комнату
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
