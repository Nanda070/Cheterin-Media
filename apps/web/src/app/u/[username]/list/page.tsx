import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userLists, users } from "@/lib/db/schema";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  type DefaultListStatus,
} from "@/lib/lists/defaults";
import { groupCompletedFranchises } from "@/lib/lists/franchise-group";

import { posterSrc } from "@/lib/media";
const PAGE_SIZE = 36;

function isListStatus(value: string | undefined): value is DefaultListStatus {
  return Boolean(value && (DEFAULT_LIST_STATUSES as readonly string[]).includes(value));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return { title: `Списки @${username}` };
}

export default async function PublicUserListPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { username } = await params;
  const sp = await searchParams;
  const db = getDb();
  const user = db
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .get();
  if (!user) notFound();

  const status: DefaultListStatus = isListStatus(sp.status) ? sp.status : "completed";
  const page = Math.max(1, Number(sp.page) || 1);

  const all = db
    .select()
    .from(userLists)
    .where(eq(userLists.userId, user.id))
    .all()
    .filter((row) => row.status === status)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  const visible =
    status === "completed"
      ? groupCompletedFranchises(
          all.map((row) => ({
            id: row.id,
            shikimoriId: row.shikimoriId,
            slug: row.slug,
            title: row.title,
            poster: row.poster,
            score: row.score,
            updatedAt: row.updatedAt,
          })),
        )
      : all;

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="page-wrap py-10 md:py-14">
      <p className="text-sm text-[var(--muted)]">
        <Link href={`/u/${encodeURIComponent(user.username)}`} className="hover:text-white">
          ← @{user.username}
        </Link>
      </p>
      <h1 className="font-logo mt-2 text-3xl font-black tracking-tight md:text-4xl">
        Списки @{user.username}
      </h1>
      <div className="mt-6 flex flex-wrap gap-2">
        {DEFAULT_LIST_STATUSES.map((id) => (
          <Link
            key={id}
            href={`/u/${encodeURIComponent(user.username)}/list?status=${id}`}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              id === status
                ? "border-[var(--accent)] text-[var(--accent)]"
                : "border-[var(--card-border)] text-[var(--muted)]"
            }`}
          >
            {DEFAULT_LIST_LABELS[id]}
          </Link>
        ))}
      </div>

      {paged.length ? (
        <>
          <div className="mt-8 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {paged.map((item) => (
              <Link
                key={item.id}
                href={`/anime/${item.slug}`}
                className="group block overflow-hidden rounded-xl bg-[var(--background-second)] transition hover:ring-1 hover:ring-[var(--accent)]/40"
              >
                <div className="aspect-[2/3] overflow-hidden">
                  {item.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={posterSrc(item.poster)}
                      alt=""
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[var(--muted)]">
                      нет постера
                    </div>
                  )}
                </div>
                <p className="line-clamp-2 px-2 py-2 text-xs font-medium">{item.title}</p>
              </Link>
            ))}
          </div>
          {totalPages > 1 ? (
            <div className="mt-8 flex items-center justify-center gap-3">
              {safePage > 1 ? (
                <Link
                  className="btn btn-ghost text-sm font-bold"
                  href={`/u/${encodeURIComponent(user.username)}/list?status=${status}&page=${safePage - 1}`}
                >
                  ← Назад
                </Link>
              ) : null}
              <span className="text-sm text-white/40">
                стр. {safePage} / {totalPages}
              </span>
              {safePage < totalPages ? (
                <Link
                  className="btn btn-ghost text-sm font-bold"
                  href={`/u/${encodeURIComponent(user.username)}/list?status=${status}&page=${safePage + 1}`}
                >
                  Дальше →
                </Link>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-8 text-[var(--muted)]">Список пуст.</p>
      )}
    </div>
  );
}
