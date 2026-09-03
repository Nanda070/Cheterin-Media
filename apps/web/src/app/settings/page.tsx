import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { parseBackupCodes } from "@/lib/auth/totp";
import { SettingsCabinet } from "@/components/settings-cabinet";
import { isShikimoriLinked, shikimoriOAuthConfigured } from "@/lib/shikimori/oauth";
import { parseSettingsTab, type SettingsTabId } from "@/lib/settings/tabs";

export const metadata = { title: "Настройки" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; msg?: string; tab?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");

  const sp = await searchParams;
  const emailFlash = sp.email === "ok" ? "ok" : sp.email === "error" ? "error" : null;
  const fromQuery = parseSettingsTab(sp.tab);
  const activeTab: SettingsTabId =
    fromQuery ?? (emailFlash ? "security" : "profile");

  return (
    <div className="page-wrap pb-20 pt-8 md:pb-24 md:pt-10">
      <header className="mx-auto mb-10 max-w-3xl md:mb-12 lg:max-w-5xl">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
          <div>
            <h1 className="font-logo text-3xl font-extrabold tracking-tight md:text-4xl">
              <span className="mr-3 inline-block h-[0.92em] w-[5px] rounded-[2px] bg-[var(--accent)] align-[-0.08em]" />
              Кабинет
            </h1>
            <p className="mt-2 text-sm font-medium text-white/45">
              @{user.username}
              {user.isAdmin ? " · админ" : user.isModerator ? " · мод" : ""}
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-[var(--muted)]">
            <Link
              href={`/u/${user.username}`}
              className="transition hover:text-[var(--accent)]"
            >
              Профиль
            </Link>
            <Link href="/list" className="transition hover:text-[var(--accent)]">
              Списки
            </Link>
            <Link href="/friends" className="transition hover:text-[var(--accent)]">
              Друзья
            </Link>
          </nav>
        </div>
      </header>

      <SettingsCabinet
        user={{
          id: user.id,
          username: user.username,
          email: user.email,
          displayName: user.displayName,
          bio: user.bio,
          avatarUrl: user.avatarUrl,
          discordId: user.discordId,
          telegramId: user.telegramId,
          telegramUsername: user.telegramUsername,
          telegram2faEnabled: Boolean(user.telegram2faEnabled),
          telegramEpisodeNotifications: Boolean(user.telegramEpisodeNotifications),
          discordEpisodeNotifications: Boolean(user.discordEpisodeNotifications),
          browserEpisodeNotifications: Boolean(user.browserEpisodeNotifications),
          emailPending: user.emailPending,
          totpEnabled: Boolean(user.totpEnabled),
          backupCodesCount: parseBackupCodes(user.totpBackupCodes).length,
          activityVisible: user.activityVisible,
          shikimoriUsername: user.shikimoriUsername,
          shikimoriOAuthConfigured: shikimoriOAuthConfigured(),
          shikimoriOAuthLinked: await isShikimoriLinked(user.id),
          lastTelegramDelivery: user.lastTelegramDelivery,
          lastDiscordDelivery: user.lastDiscordDelivery,
          notifyMuted: Boolean(user.notifyMuted),
          notifyDigestEnabled: Boolean(user.notifyDigestEnabled),
        }}
        emailFlash={emailFlash}
        emailMsg={sp.msg || null}
        activeTab={activeTab}
      />
    </div>
  );
}
