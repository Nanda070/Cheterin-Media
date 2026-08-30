import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { isFeatureEnabled } from "@/lib/features/flags";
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
  const hanimeEnabled = isFeatureEnabled("hanime");
  const userPayload = user
    ? {
        username: user.username,
        avatarUrl: user.avatarUrl,
        isAdmin: user.isAdmin,
        isModerator: user.isModerator,
        canViewAdult: user.canViewAdult && hanimeEnabled,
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
        <div className="page-wrap flex min-w-0 items-center gap-2">
          <Link
            href="/"
            className="font-logo max-w-[36%] shrink-0 truncate text-lg font-extrabold tracking-tight sm:text-xl"
          >
            Chet<span className="text-[var(--accent)]">Media</span>
          </Link>
          <HeaderSearch compact />
          <div className="flex shrink-0 items-center gap-1">
            <RandomAnimeButton />
            {userPayload ? (
              <NotificationsBell
                browserAlertsEnabled={Boolean(userPayload.browserEpisodeNotifications)}
              />
            ) : null}
            {/* Schedule lives here on mobile when both feature tabs fill the bottom bar */}
            <Link href="/schedule" className="icon-btn" title="Расписание" aria-label="Расписание">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M3 10h18M8 3v4M16 3v4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </Link>
            {userPayload ? (
              <UserMenu
                username={userPayload.username}
                avatarUrl={userPayload.avatarUrl}
                isAdmin={userPayload.isAdmin}
                isModerator={userPayload.isModerator}
                canViewAdult={userPayload.canViewAdult && hanimeEnabled}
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
