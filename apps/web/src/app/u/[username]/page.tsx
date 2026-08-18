import { eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { FollowButton } from "@/components/follow-button";
import { getCurrentUser } from "@/lib/auth/session";
import { isTeam404Member } from "@/lib/auth/team";
import { getDb } from "@/lib/db";
import {
  episodeProgress,
  userCategories,
  userCategoryItems,
  userLists,
  users,
} from "@/lib/db/schema";
import { getUserStreak } from "@/lib/streaks/record";

const WATCH_HISTORY_LIMIT = 18;

function formatWatchWhen(date: Date) {
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return { title: `@${username}` };
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const db = getDb();
  const user = db
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${username.toLowerCase()}`)
    .get();

  if (!user) notFound();

  const me = await getCurrentUser();
  const isOwner = me?.id === user.id;
  const team404 = isTeam404Member(user);

  const lists = db.select().from(userLists).where(eq(userLists.userId, user.id)).all();
  const summary = {
    watching: lists.filter((x) => x.status === "watching").length,
    planned: lists.filter((x) => x.status === "planned").length,
    completed: lists.filter((x) => x.status === "completed").length,
    dropped: lists.filter((x) => x.status === "dropped").length,
    total: lists.length,
  };

  const publicCatsQuery = db
    .select()
    .from(userCategories)
    .where(eq(userCategories.userId, user.id))
    .all()
    .filter((c) => isOwner || c.isPublic)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  const categoriesWithItems = publicCatsQuery.map((cat) => {
    const allItems = db
      .select()
      .from(userCategoryItems)
      .where(eq(userCategoryItems.categoryId, cat.id))
      .all()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { ...cat, items: allItems.slice(0, 12), itemCount: allItems.length };
  });

  const allProgress = db
    .select()
    .from(episodeProgress)
    .where(eq(episodeProgress.userId, user.id))
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const watchHistory = allProgress.slice(0, WATCH_HISTORY_LIMIT);
  /** Playback episode per anime — preferred over list episodesWatched for watch links. */
  const progressEpisodeByAnime = new Map(
    allProgress.map((row) => [row.shikimoriId, row.episode]),
  );
  const streak = getUserStreak(user.id);

  return (
    <div className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[280px] bg-[radial-gradient(ellipse_at_top,color-mix(in_oklab,var(--accent)_22%,transparent),transparent_65%)]"
      />

      <div className="page-wrap relative py-10 md:py-14">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="flex items-start gap-5">
            <UserAvatar username={user.username} avatarUrl={user.avatarUrl} size="xl" />
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
                Профиль
              </p>
              <h1 className="font-logo mt-1 text-4xl font-black tracking-tight md:text-5xl">
                @{user.username}
              </h1>
              <p className="mt-2 text-[var(--muted-2)]">
                {user.displayName || "Пользователь ChetMedia"}
              </p>
              {user.bio ? (
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--muted)] whitespace-pre-wrap">
                  {user.bio}
                </p>
              ) : (
                <p className="mt-4 max-w-xl text-sm text-[var(--muted)]">
                  Пока без описания.
                </p>
              )}
            </div>
          </div>

          {isOwner ? (
            <Link href="/settings" className="btn btn-primary !rounded-xl self-start">
              Редактировать
            </Link>
          ) : (
            <div className="flex flex-col items-start gap-2 self-start">
              <FollowButton username={user.username} viewerLoggedIn={Boolean(me)} />
              {user.activityVisible === "friends" || user.activityVisible === "private" ? (
                <p className="max-w-xs text-xs text-[var(--muted)]">
                  Активность видна только друзьям
                  {user.activityVisible === "private" ? " (или скрыта)" : ""}.
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="mt-10 flex flex-wrap gap-6 border-y border-white/[.06] py-5 text-sm">
          <Stat label="Всего в списках" value={summary.total} />
          <Stat label="Смотрю" value={summary.watching} />
          <Stat label="В планах" value={summary.planned} />
          <Stat label="Просмотрено" value={summary.completed} />
          {streak.currentStreak > 0 || streak.longestStreak > 0 ? (
            <Stat
              label="Серия дней"
              value={streak.currentStreak || streak.longestStreak}
            />
          ) : null}
        </div>
        {streak.currentStreak > 0 || streak.longestStreak > 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            Просмотр{" "}
            <span className="font-semibold text-[var(--accent)]">
              {streak.currentStreak}{" "}
              {streak.currentStreak === 1
                ? "день"
                : streak.currentStreak < 5
                  ? "дня"
                  : "дней"}
            </span>{" "}
            подряд
            {streak.longestStreak > 0
              ? ` · рекорд ${streak.longestStreak}`
              : null}
            . День засчитывается за прогресс ≥2 мин или новую серию.
          </p>
        ) : null}

        {(user.role === "admin" ||
          user.role === "moderator" ||
          team404 ||
          summary.completed >= 10 ||
          summary.watching >= 1 ||
          watchHistory.length >= 5) && (
          <div className="mt-6 flex flex-wrap gap-2">
            {user.role === "admin" ? (
              <Badge tone="accent">Администратор</Badge>
            ) : null}
            {user.role === "moderator" ? (
              <Badge tone="accent">Модератор</Badge>
            ) : null}
            {team404 ? <Badge tone="team">Команда 404</Badge> : null}
            {summary.completed >= 50 ? (
              <Badge>50+ просмотрено</Badge>
            ) : summary.completed >= 10 ? (
              <Badge>10+ просмотрено</Badge>
            ) : null}
            {summary.watching >= 1 ? <Badge>Сейчас смотрит</Badge> : null}
            {watchHistory.length >= 5 ? <Badge>Активный зритель</Badge> : null}
          </div>
        )}

        {(() => {
          const watching = lists
            .filter((x) => x.status === "watching")
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .slice(0, 18);
          if (!watching.length) return null;
          return (
            <section className="mt-12 space-y-4">
              <div>
                <h2 className="section-title">
                  <span className="section-bar" />
                  Сейчас смотрит
                </h2>
                <p className="section-sub">Из списка «Смотрю»</p>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {watching.map((item) => {
                  const episode =
                    progressEpisodeByAnime.get(item.shikimoriId) ??
                    item.episodesWatched;
                  return (
                    <Link
                      key={item.id}
                      href={
                        episode > 0
                          ? `/watch/${item.slug}/${episode}`
                          : `/anime/${item.slug}`
                      }
                      className="group block overflow-hidden rounded-xl bg-[var(--background-second)] transition hover:ring-1 hover:ring-[var(--accent)]/40"
                    >
                      <div className="aspect-[2/3] overflow-hidden">
                        {item.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.poster}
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
                      {episode > 0 ? (
                        <p className="px-2 pb-2 text-[10px] text-[var(--accent)]">
                          эп {episode}
                        </p>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {(() => {
          const completed = lists
            .filter((x) => x.status === "completed")
            .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
            .slice(0, 12);
          if (!completed.length) return null;
          return (
            <section className="mt-12 space-y-4">
              <div>
                <h2 className="section-title">
                  <span className="section-bar" />
                  Просмотрено
                </h2>
                <p className="section-sub">Недавние из списка</p>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {completed.map((item) => (
                  <Link
                    key={item.id}
                    href={`/anime/${item.slug}`}
                    className="group block overflow-hidden rounded-xl bg-[var(--background-second)] transition hover:ring-1 hover:ring-[var(--accent)]/40"
                  >
                    <div className="aspect-[2/3] overflow-hidden">
                      {item.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.poster}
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
            </section>
          );
        })()}

        <section className="mt-12 space-y-6">
          <div>
            <h2 className="section-title">
              <span className="section-bar" />
              История просмотра
            </h2>
            <p className="section-sub">
              Недавние тайтлы из прогресса
              {isOwner ? " (видно всем на профиле)" : ""}
              {isOwner ? (
                <>
                  {" · "}
                  <Link
                    href="/list?status=history"
                    className="text-[var(--accent)] hover:underline"
                  >
                    Открыть в списках
                  </Link>
                </>
              ) : null}
            </p>
          </div>

          {watchHistory.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {watchHistory.map((item) => (
                <Link
                  key={item.id}
                  href={`/watch/${item.slug}/${item.episode}`}
                  className="card-panel flex gap-3 p-3 transition hover:border-[var(--accent)]/40"
                >
                  <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
                    {item.poster ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.poster}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-semibold">{item.title}</p>
                    <p className="mt-1 text-sm text-[var(--accent)]">
                      Эпизод {item.episode}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {formatWatchWhen(item.updatedAt)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-[var(--muted)]">
              {isOwner
                ? "Пока пусто — начни смотреть, и история появится здесь."
                : "Истории просмотра пока нет."}
            </p>
          )}
        </section>

        <section className="mt-12 space-y-6">
          <div>
            <h2 className="section-title">
              <span className="section-bar" />
              Списки
            </h2>
            <p className="section-sub">
              {isOwner ? "Твои списки (включая приватные)" : "Публичные списки"}
            </p>
          </div>

          {categoriesWithItems.length ? (
            <div className="space-y-10">
              {categoriesWithItems.map((cat) => (
                <div key={cat.id}>
                  <div className="mb-3 flex items-baseline gap-2">
                    <h3 className="font-logo text-xl font-bold">{cat.name}</h3>
                    <span className="text-xs text-[var(--muted)]">
                      {cat.isPublic ? "публичная" : "приватная"} · {cat.itemCount}
                    </span>
                  </div>
                  {cat.items.length ? (
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                      {cat.items.map((item) => (
                        <Link
                          key={item.id}
                          href={`/anime/${item.slug}`}
                          className="group block overflow-hidden rounded-xl bg-[var(--background-second)] transition hover:ring-1 hover:ring-[var(--accent)]/40"
                        >
                          <div className="aspect-[2/3] overflow-hidden">
                            {item.poster ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.poster}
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
                  ) : (
                    <p className="text-sm text-[var(--muted)]">Пока пусто.</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[var(--muted)]">
              {isOwner
                ? "Создай категории в настройках и добавляй аниме со страниц тайтлов."
                : "Публичных категорий пока нет."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-2xl font-bold tabular-nums text-white">{value}</p>
      <p className="text-[var(--muted)]">{label}</p>
    </div>
  );
}

function Badge({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "accent" | "team";
}) {
  const cls =
    tone === "accent"
      ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
      : tone === "team"
        ? "border-[#ff3b5c]/40 bg-[#ff3b5c]/15 text-[#ff3b5c]"
        : "border-white/[.1] bg-white/[.04] text-white/70";
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {children}
    </span>
  );
}
