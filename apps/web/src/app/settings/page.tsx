import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { parseBackupCodes } from "@/lib/auth/totp";
import { SettingsCabinet } from "@/components/settings-cabinet";
import { isShikimoriLinked, shikimoriOAuthConfigured } from "@/lib/shikimori/oauth";
import { valqauymView } from "@/lib/valqauym/membership";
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
          notifyQuietStartMin: user.notifyQuietStartMin ?? null,
          notifyQuietEndMin: user.notifyQuietEndMin ?? null,
          uiDensity: user.uiDensity || "comfort",
          profilePinnedQuote: user.profilePinnedQuote,
          profilePinnedTitle: user.profilePinnedTitle,
          profilePinnedSlug: user.profilePinnedSlug,
          profileAccent: user.profileAccent,
          profileBannerUrl: user.profileBannerUrl,
          profileCardSkin: user.profileCardSkin || "poster",
          valqauymBadge: valqauymView(user).member ? Boolean(user.showValqauymBadge) : null,
          listActivityVisible: user.listActivityVisible || "friends",
          profilePinnedPartyKind: user.profilePinnedPartyKind,
          profilePinnedPartyRef: user.profilePinnedPartyRef,
          backupEmail: user.backupEmail,
          loginAlertsEnabled: Boolean(user.loginAlertsEnabled),
          autoWatchMinutes: user.autoWatchMinutes,
          shikimoriDailySync: Boolean(user.shikimoriDailySync),
          quietCatalog: Boolean(user.quietCatalog),
          spoilerSafeMode: Boolean(user.spoilerSafeMode),
          spoilerBlockEndPct: user.spoilerBlockEndPct ?? 8,
          searchFranchiseCollapse: Boolean(user.searchFranchiseCollapse),
          eveningSlotMin: user.eveningSlotMin ?? 180,
          eveningExcludeOngoing: Boolean(user.eveningExcludeOngoing),
          notifyChannelPriority: user.notifyChannelPriority ?? null,
        }}
        emailFlash={emailFlash}
        emailMsg={sp.msg || null}
        activeTab={activeTab}
      />
    </div>
  );
}
