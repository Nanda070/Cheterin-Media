import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { HeaderSearch } from "@/components/header-search";
import { NotificationsBell } from "@/components/notifications-bell";
import { RandomAnimeButton } from "@/components/random-anime-button";
import { SiteHeaderActions } from "@/components/site-header-actions";
import { UserMenu } from "@/components/user-menu";

export async function SiteHeader({
  threadsEnabled = true,
}: {
  threadsEnabled?: boolean;
}) {
  const user = await getCurrentUser();
  const userPayload = user
    ? {
        username: user.username,
        avatarUrl: user.avatarUrl,
        isAdmin: user.isAdmin,
        isModerator: user.isModerator,
        browserEpisodeNotifications: user.browserEpisodeNotifications,
      }
    : null;

  return (
    <>
      <header className="sticky top-0 z-[60] hidden border-b border-white/[.06] bg-[#080808]/95 backdrop-blur-xl md:block">
        <div className="page-wrap flex h-[72px] items-center gap-4 lg:gap-6">
          <Link
            href="/"
            className="font-logo shrink-0 text-2xl font-extrabold tracking-tight text-[var(--foreground)] md:text-3xl"
          >
            Chet<span className="text-[var(--accent)]">Media</span>
          </Link>

          <HeaderSearch />

          <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
            <RandomAnimeButton />
            <SiteHeaderActions
              user={userPayload}
              threadsEnabled={threadsEnabled}
            />
          </div>
        </div>
      </header>

      <header className="fixed inset-x-0 top-0 z-[850] border-b border-white/[.06] bg-[#080808]/95 pt-[max(0.5rem,env(safe-area-inset-top,0px))] pb-2 backdrop-blur-xl md:hidden">
        <div className="page-wrap grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <Link
            href="/"
            className="font-logo shrink-0 text-base font-extrabold tracking-tight sm:text-lg"
          >
            Chet<span className="text-[var(--accent)]">Media</span>
          </Link>
          <HeaderSearch compact />
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <span className="hidden min-[420px]:contents">
              <RandomAnimeButton />
            </span>
            {userPayload ? (
              <NotificationsBell
                browserAlertsEnabled={Boolean(userPayload.browserEpisodeNotifications)}
              />
            ) : null}
            {userPayload ? (
              <UserMenu
                username={userPayload.username}
                avatarUrl={userPayload.avatarUrl}
                isAdmin={userPayload.isAdmin}
                isModerator={userPayload.isModerator}
              />
            ) : null}
          </div>
        </div>
      </header>
      <div
        className="h-[calc(68px+env(safe-area-inset-top,0px))] md:hidden"
        aria-hidden
      />
    </>
  );
}
