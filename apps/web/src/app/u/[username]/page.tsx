import { eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { UserAvatar } from "@/components/user-avatar";
import { FollowButton } from "@/components/follow-button";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  dropNights,
  episodeProgress,
  userCategories,
  userCategoryItems,
  userLists,
  users,
} from "@/lib/db/schema";
import { ProfileCompletedGrid } from "@/components/profile-completed-grid";
import { groupCompletedFranchises } from "@/lib/lists/franchise-group";
import {
  computeProfileBadges,
  resolveShowcaseBadges,
  type ProfileBadge,
} from "@/lib/profile/badges";
import { canSeeActivity } from "@/lib/social/activity";
import { getUserStreak } from "@/lib/streaks/record";

const WATCH_HISTORY_LIMIT = 18;
const EPISODE_SECONDS = 1440; // ~24 min

function formatWatchWhen(date: Date) {
  return date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function progressPercent(seconds: number | undefined | null) {
  if (!seconds || seconds <= 0) return 0;
  return Math.min(100, Math.round((seconds / EPISODE_SECONDS) * 100));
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
  const activityVisible = canSeeActivity(me?.id ?? null, user);

  const lists = db.select().from(userLists).where(eq(userLists.userId, user.id)).all();
  const summary = {
    watching: lists.filter((x) => x.status === "watching").length,
    planned: lists.filter((x) => x.status === "planned").length,
    completed: lists.filter((x) => x.status === "completed").length,
    dropped: lists.filter((x) => x.status === "dropped").length,
    total: lists.length,
  };

  const completedItems = lists
    .filter((x) => x.status === "completed")
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const franchiseGroups = groupCompletedFranchises(
    completedItems.map((item) => ({
      id: item.id,
      shikimoriId: item.shikimoriId,
      slug: item.slug,
      title: item.title,
      poster: item.poster,
      updatedAt: item.updatedAt,
    })),
  );
  const completedFranchiseCount = franchiseGroups.filter((g) => g.groupedCount >= 2).length;

  const hasDropNightCreated = Boolean(
    db.select({ id: dropNights.id }).from(dropNights).where(eq(dropNights.createdBy, user.id)).get(),
  );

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
  /** Playback episode + seconds per anime — preferred over list episodesWatched for watch links. */
  const progressByAnime = new Map(
    allProgress.map((row) => [row.shikimoriId, { episode: row.episode, seconds: row.seconds }]),
  );
  const streak = getUserStreak(user.id);

  const earnedBadges = computeProfileBadges(
    { id: user.id, role: user.role, email: user.email, username: user.username },
    {
      currentStreak: streak.currentStreak,
      completedCount: summary.completed,
      watchingCount: summary.watching,
      completedFranchiseCount,
      hasDropNightCreated,
    },
  );
  const displayBadges = resolveShowcaseBadges(earnedBadges, user.showcaseBadges);

  const rootStyle: CSSProperties | undefined = user.profileAccent
    ? ({ ["--accent" as string]: user.profileAccent } as CSSProperties)
    : undefined;

  const hasPin = Boolean(user.profilePinnedQuote || user.profilePinnedTitle);
  const pinHref = user.profilePinnedSlug
    ? `/anime/${encodeURIComponent(user.profilePinnedSlug)}`
    : null;

  return (
    <div className="relative overflow-hidden" style={rootStyle}>
      {user.profileBannerUrl ? (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[280px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={user.profileBannerUrl}
            alt=""
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/70 to-[var(--background)]" />
        </div>
      ) : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[280px] bg-[radial-gradient(ellipse_at_top,color-mix(in_oklab,var(--accent)_22%,transparent),transparent_65%)]"
        />
      )}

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
              {hasPin ? (
                <div className="mt-4 max-w-xl rounded-xl border border-white/[.08] bg-white/[.03] px-3.5 py-3">
                  {user.profilePinnedQuote ? (
                    <p className="text-sm italic leading-relaxed text-[var(--muted-2)]">
                      «{user.profilePinnedQuote}»
                    </p>
                  ) : null}
                  {user.profilePinnedTitle ? (
                    pinHref ? (
                      <Link
                        href={pinHref}
                        className={`block text-sm font-semibold text-[var(--accent)] hover:underline ${
                          user.profilePinnedQuote ? "mt-2" : ""
                        }`}
                      >
                        {user.profilePinnedTitle}
                      </Link>
                    ) : (
                      <p
                        className={`text-sm font-semibold text-[var(--accent)] ${
                          user.profilePinnedQuote ? "mt-2" : ""
                        }`}
                      >
                        {user.profilePinnedTitle}
                      </p>
                    )
                  ) : null}
                </div>
              ) : null}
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
          <Link
            href={`/u/${encodeURIComponent(user.username)}/list?status=completed`}
            className="hover:opacity-80"
          >
            <Stat label="Просмотрено" value={summary.completed} />
          </Link>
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

        {displayBadges.length ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {displayBadges.map((badge) => (
              <Badge key={badge.id} badge={badge} />
            ))}
          </div>
        ) : null}

        {activityVisible
          ? (() => {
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
                      const prog = progressByAnime.get(item.shikimoriId);
                      const episode = prog?.episode ?? item.episodesWatched;
                      const pct = progressPercent(prog?.seconds);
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
                          <div className="relative aspect-[2/3] overflow-hidden">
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
                            {pct > 0 ? (
                              <div className="absolute inset-x-0 bottom-0 h-1 bg-black/40">
                                <div
                                  className="h-full bg-[var(--accent)]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            ) : null}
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
            })()
          : !isOwner && summary.watching > 0 ? (
              <section className="mt-12">
                <h2 className="section-title">
                  <span className="section-bar" />
                  Сейчас смотрит
                </h2>
                <p className="mt-2 text-sm text-[var(--muted)]">скрыто</p>
              </section>
            ) : null}

        <ProfileCompletedGrid
          username={user.username}
          items={franchiseGroups.map((item) => ({
            id: item.id,
            slug: item.slug,
            title: item.title,
            poster: item.poster,
          }))}
        />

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

function Badge({ badge }: { badge: ProfileBadge }) {
  const tone = badge.rare
    ? badge.id === "team404"
      ? "team"
      : "accent"
    : "muted";
  const cls =
    tone === "accent"
      ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]"
      : tone === "team"
        ? "border-[#ff3b5c]/40 bg-[#ff3b5c]/15 text-[#ff3b5c]"
        : "border-white/[.1] bg-white/[.04] text-white/70";
  return (
    <span
      title={badge.description}
      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {badge.label}
    </span>
  );
}
