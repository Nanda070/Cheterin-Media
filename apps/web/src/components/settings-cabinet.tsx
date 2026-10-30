"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  changePasswordAction,
  clearAvatarAction,
  confirmTotpSetupAction,
  createTelegramLinkAction,
  disableTotpAction,
  regenerateBackupCodesAction,
  requestEmailChangeAction,
  setTelegramTwoFactorAction,
  startTotpSetupAction,
  unlinkDiscordAction,
  unlinkTelegramAction,
  updateDiscordEpisodeNotificationsAction,
  updateTelegramEpisodeNotificationsAction,
  updateBrowserEpisodeNotificationsAction,
  updateProfileAction,
  type SettingsState,
} from "@/lib/auth/settings-actions";
import { UserAvatar } from "@/components/user-avatar";
import { CategoriesManager } from "@/components/categories-manager";
import { AccountExportButton } from "@/components/account-export-button";
import { ListExportButtons } from "@/components/list-export-buttons";
import { SettingsDensityToggle } from "@/components/settings-density-toggle";
import { SettingsDigestTile } from "@/components/settings-digest-tile";
import { PrivacySettings, ShikimoriImport } from "@/components/settings-privacy";
import { ValqauymBadgeSetting } from "@/components/settings-valqauym";
import { PublicProfileSettings } from "@/components/settings-public-profile";
import {
  SettingsBlacklist,
  SettingsPlayerKeybinds,
  SettingsSecurityExtras,
} from "@/components/settings-extras";
import { SettingsMegaPanel } from "@/components/settings-mega-panel";
import { SettingsSessions } from "@/components/settings-sessions";
import { SeasonRecapCard } from "@/components/season-recap-card";
import { SupportTicketForm } from "@/components/support-ticket-form";
import { ProfileQrCode } from "@/components/profile-qr-code";
import { AnixartListsImport } from "@/components/anixart-lists-import";
import { CsvRatingsImport } from "@/components/csv-ratings-import";
import { ImportDiffPanel, XmlListsImport } from "@/components/import-diff-panel";
import { QuietCatalogToggle } from "@/components/quiet-catalog-toggle";
import {
  SettingsFeaturePackPrefs,
  SettingsFranchiseCollapse,
} from "@/components/settings-feature-pack";
import {
  SETTINGS_TABS,
  type SettingsTabId,
} from "@/lib/settings/tabs";
import {
  SettingsActionButton,
  SettingsActionLink,
  SettingsActionStack,
  SettingsCard,
  SettingsRow,
  SETTINGS_CARD,
} from "@/components/settings-ui";

export { SETTINGS_TABS, parseSettingsTab, type SettingsTabId } from "@/lib/settings/tabs";

type Props = {
  user: {
    id: string;
    username: string;
    email: string;
    displayName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    discordId: string | null;
    telegramId: string | null;
    telegramUsername: string | null;
    telegram2faEnabled: boolean;
    telegramEpisodeNotifications: boolean;
    discordEpisodeNotifications: boolean;
    browserEpisodeNotifications: boolean;
    emailPending: string | null;
    totpEnabled: boolean;
    backupCodesCount: number;
    activityVisible: string;
    shikimoriUsername: string | null;
    shikimoriOAuthConfigured?: boolean;
    shikimoriOAuthLinked?: boolean;
    lastTelegramDelivery?: string | null;
    lastDiscordDelivery?: string | null;
    notifyMuted?: boolean;
    notifyDigestEnabled?: boolean;
    notifyQuietStartMin?: number | null;
    notifyQuietEndMin?: number | null;
    uiDensity?: string;
    profilePinnedQuote?: string | null;
    profilePinnedTitle?: string | null;
    profilePinnedSlug?: string | null;
    profileAccent?: string | null;
    profileBannerUrl?: string | null;
    profileCardSkin?: string;
    /** Set only when the integration is on and the user is a Val Qauym member. */
    valqauymBadge?: boolean | null;
    listActivityVisible?: string;
    profilePinnedPartyKind?: string | null;
    profilePinnedPartyRef?: string | null;
    backupEmail?: string | null;
    loginAlertsEnabled?: boolean;
    autoWatchMinutes?: number | null;
    shikimoriDailySync?: boolean;
    quietCatalog?: boolean;
    spoilerSafeMode?: boolean;
    spoilerBlockEndPct?: number;
    searchFranchiseCollapse?: boolean;
    eveningSlotMin?: number;
    eveningExcludeOngoing?: boolean;
    notifyChannelPriority?: string | null;
  };
  emailFlash?: "ok" | "error" | null;
  emailMsg?: string | null;
  activeTab: SettingsTabId;
};

function SectionHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="mb-8">
      <h2 className="font-logo text-xl font-bold tracking-tight text-[var(--muted-2)] md:text-2xl">{title}</h2>
      <p className="mt-2.5 max-w-md text-sm leading-relaxed text-[var(--muted)]">{children}</p>
    </header>
  );
}

function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">{children}</span>;
}

function StatusDot({
  on,
  tone = "success",
}: {
  on: boolean;
  tone?: "success" | "discord" | "telegram" | "browser";
}) {
  const onClass =
    tone === "discord"
      ? "bg-[#5865F2]"
      : tone === "telegram"
        ? "bg-[#2AABEE]"
        : tone === "browser"
          ? "bg-[var(--accent)]"
          : "bg-[var(--success)]";
  return (
    <span
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
        on ? onClass : "bg-white/25"
      }`}
      aria-hidden
    />
  );
}

function ServiceMark({ service }: { service: "discord" | "telegram" }) {
  return (
    <span
      className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-bold text-white ${
        service === "discord" ? "bg-[#5865F2]/85" : "bg-[#2AABEE]/85"
      }`}
      aria-hidden
    >
      {service === "discord" ? "D" : "T"}
    </span>
  );
}

function Toggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-white/15 p-0.5 transition checked:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40 after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition checked:after:translate-x-4"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

function BackupCodesBox({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[.12] bg-white/[.02] p-5 sm:p-6">
      <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
        Резервные коды
      </p>
      <ul className="grid grid-cols-2 gap-x-5 gap-y-2 font-mono text-[13px] text-[var(--muted-2)]">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </div>
  );
}

function tabHref(id: SettingsTabId, emailFlash?: "ok" | "error" | null, emailMsg?: string | null) {
  const params = new URLSearchParams();
  params.set("tab", id);
  if (emailFlash) params.set("email", emailFlash);
  if (emailMsg) params.set("msg", emailMsg);
  return `/settings?${params.toString()}`;
}

function SettingsNavPills({
  activeTab,
  emailFlash,
  emailMsg,
}: {
  activeTab: SettingsTabId;
  emailFlash?: "ok" | "error" | null;
  emailMsg?: string | null;
}) {
  return (
    <nav
      className="mb-6 overflow-x-auto overscroll-x-contain pb-1 lg:hidden [-webkit-overflow-scrolling:touch]"
      aria-label="Разделы настроек"
    >
      <ul className="flex w-max gap-2">
        {SETTINGS_TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <li key={tab.id}>
              <Link
                href={tabHref(tab.id, emailFlash, emailMsg)}
                scroll={false}
                className={`flex min-h-10 items-center whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-[var(--accent)] text-white"
                    : "bg-white/[.04] text-[var(--muted)] hover:bg-white/[.07] hover:text-white"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SettingsNavSide({
  activeTab,
  emailFlash,
  emailMsg,
}: {
  activeTab: SettingsTabId;
  emailFlash?: "ok" | "error" | null;
  emailMsg?: string | null;
}) {
  return (
    <aside className="hidden w-44 shrink-0 lg:block xl:w-48">
      <nav className="sticky top-24" aria-label="Разделы настроек">
        <ul className="space-y-1">
          {SETTINGS_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <li key={tab.id}>
                <Link
                  href={tabHref(tab.id, emailFlash, emailMsg)}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex min-h-10 items-center rounded-xl px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-[var(--accent)]/15 text-white"
                      : "text-[var(--muted)] hover:bg-white/[.05] hover:text-white"
                  }`}
                >
                  <span
                    className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition ${
                      active ? "bg-[var(--accent)]" : "bg-transparent"
                    }`}
                    aria-hidden
                  />
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

export function SettingsCabinet({ user, emailFlash, emailMsg, activeTab }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);
  const [localAvatar, setLocalAvatar] = useState(user.avatarUrl);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const [importDiffKey, setImportDiffKey] = useState(0);

  const [profileState, profileAction, profilePending] = useActionState(updateProfileAction, {});
  const [passState, passAction, passPending] = useActionState(changePasswordAction, {});
  const [emailState, emailAction, emailPending] = useActionState(requestEmailChangeAction, {});
  const [totpConfirmState, totpConfirmAction, totpConfirmPending] = useActionState(
    confirmTotpSetupAction,
    {},
  );
  const [disableState, disableAction, disablePending] = useActionState(disableTotpAction, {});
  const [regenState, regenAction, regenPending] = useActionState(regenerateBackupCodesAction, {});
  const [telegram2faState, telegram2faAction, telegram2faPending] = useActionState(
    setTelegramTwoFactorAction,
    {},
  );

  const [totpSetup, setTotpSetup] = useState<SettingsState | null>(null);
  const [totpBusy, setTotpBusy] = useState(false);
  const [shownBackupCodes, setShownBackupCodes] = useState<string[] | null>(null);
  const [seenTotpConfirm, setSeenTotpConfirm] = useState(totpConfirmState);
  const [seenRegen, setSeenRegen] = useState(regenState);
  const [seenDisable, setSeenDisable] = useState(disableState);

  if (totpConfirmState !== seenTotpConfirm) {
    setSeenTotpConfirm(totpConfirmState);
    if (totpConfirmState.ok && totpConfirmState.backupCodes) {
      setShownBackupCodes(totpConfirmState.backupCodes);
    }
  }
  if (regenState !== seenRegen) {
    setSeenRegen(regenState);
    if (regenState.backupCodes) setShownBackupCodes(regenState.backupCodes);
  }
  if (disableState !== seenDisable) {
    setSeenDisable(disableState);
    if (disableState.ok) {
      setShownBackupCodes(null);
      setTotpSetup(null);
    }
  }

  useEffect(() => {
    if (totpConfirmState.ok && totpConfirmState.backupCodes) {
      router.refresh();
    }
  }, [totpConfirmState, router]);

  useEffect(() => {
    if (disableState.ok) {
      router.refresh();
    }
  }, [disableState, router]);

  async function uploadAvatar(file: File) {
    setAvatarBusy(true);
    setAvatarErr(null);
    const fd = new FormData();
    fd.set("avatar", file);
    try {
      const res = await fetch("/api/avatar/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setAvatarErr(
          data.error === "too_large"
            ? "Максимум 2 МБ"
            : data.error === "only_images"
              ? "Только JPG, PNG, WEBP, GIF"
              : "Не удалось загрузить",
        );
        return;
      }
      setLocalAvatar(data.avatarUrl);
      setFeedback({ message: "Аватар обновлён" });
      router.refresh();
    } catch {
      setAvatarErr("Ошибка сети");
      setFeedback({ message: "Ошибка сети", error: true });
    } finally {
      setAvatarBusy(false);
    }
  }

  async function start2fa() {
    setTotpBusy(true);
    try {
      const res = await startTotpSetupAction();
      setTotpSetup(res);
    } finally {
      setTotpBusy(false);
    }
  }

  const actionResult = [
    telegram2faState,
    regenState,
    disableState,
    totpConfirmState,
    emailState,
    passState,
    profileState,
  ].find((state) => state.error || (state.ok && state.message));
  const visibleFeedback =
    feedback ??
    (actionResult?.error
      ? { message: actionResult.error, error: true }
      : actionResult?.ok && actionResult.message
        ? { message: actionResult.message }
        : emailFlash
          ? {
              message: emailFlash === "ok" ? "Email подтверждён и обновлён." : emailMsg || "Не удалось подтвердить email",
              error: emailFlash === "error",
            }
          : null);

  return (
    <div className="mx-auto max-w-3xl pb-8 lg:max-w-5xl">
      {visibleFeedback ? (
        <div
          role="status"
          className={`fixed right-4 top-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur ${
            visibleFeedback.error
              ? "border-[var(--danger)]/35 bg-[#090909]/95 text-[var(--danger)]"
              : "border-[var(--success)]/30 bg-[#090909]/95 text-[var(--success)]"
          }`}
        >
          {visibleFeedback.message}
        </div>
      ) : null}
      <header className="mb-8 rounded-2xl border border-white/[.07] bg-white/[.02] p-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <UserAvatar
            username={user.username}
            avatarUrl={localAvatar}
            size="lg"
            className="!h-14 !w-14 shrink-0 ring-2 ring-white/[.08]"
          />
          <div className="min-w-0">
            <h1 className="font-logo text-2xl font-extrabold tracking-tight">Кабинет</h1>
            <p className="truncate text-sm text-[var(--muted)]">@{user.username}</p>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span className={user.discordId ? "text-[#5865F2]" : "text-[var(--muted)]"}>
                Discord · {user.discordId ? "подключён" : "не подключён"}
              </span>
              <span className={user.telegramId ? "text-[#2AABEE]" : "text-[var(--muted)]"}>
                Telegram · {user.telegramId ? "подключён" : "не подключён"}
              </span>
              <span className={user.shikimoriUsername ? "text-[var(--success)]" : "text-[var(--muted)]"}>
                Shikimori · {user.shikimoriUsername ? "указан" : "не указан"}
              </span>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold sm:mt-0 sm:justify-end">
          <Link href={`/u/${user.username}`} className="text-[var(--muted)] transition hover:text-[var(--accent)]">
            Как видят другие
          </Link>
          <Link href="/list" className="text-[var(--muted)] transition hover:text-[var(--accent)]">Списки</Link>
          <Link href="/friends" className="text-[var(--muted)] transition hover:text-[var(--accent)]">Друзья</Link>
        </div>
      </header>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <SettingsNavSide activeTab={activeTab} emailFlash={emailFlash} emailMsg={emailMsg} />
        <div className="min-w-0 flex-1">
          <SettingsNavPills activeTab={activeTab} emailFlash={emailFlash} emailMsg={emailMsg} />

        {activeTab === "profile" ? (
          <section>
            <SectionHead title="Профиль">
              Аватар, имя, оформление публичной страницы и QR-ссылка.
            </SectionHead>
            <SeasonRecapCard />
            {user.valqauymBadge != null ? (
              <ValqauymBadgeSetting initial={user.valqauymBadge} />
            ) : null}
            <div className="mb-8 flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-6">
              <div className="relative shrink-0">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadAvatar(f);
                  }}
                />
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                  className="group relative block overflow-hidden rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] disabled:opacity-60"
                  aria-label="Загрузить аватар"
                >
                  <UserAvatar
                    username={user.username}
                    avatarUrl={localAvatar}
                    size="xl"
                    className="!h-[7.25rem] !w-[7.25rem] !text-4xl ring-2 ring-white/[.08] transition duration-200 group-hover:ring-[var(--accent)]/35"
                  />
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-[#090909]/55 opacity-0 backdrop-blur-[2px] transition duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                    <span className="text-xs font-semibold tracking-wide text-white">
                      {avatarBusy ? "…" : "Изменить"}
                    </span>
                  </span>
                </button>
              </div>
              <div className="min-w-0 space-y-2.5">
                <p className="text-sm text-[var(--muted)]">JPG, PNG, WEBP или GIF · до 2 МБ</p>
                <div className="flex flex-wrap items-center gap-2">
                  {localAvatar ? (
                    <form
                      action={async () => {
                        await clearAvatarAction();
                        setLocalAvatar(null);
                        setFeedback({ message: "Аватар удалён" });
                        router.refresh();
                      }}
                    >
                      <button type="submit" className="btn btn-ghost !rounded-xl !px-4 !py-2.5 text-sm">
                        Убрать
                      </button>
                    </form>
                  ) : null}
                </div>
                {avatarErr ? <p className="text-sm text-[var(--danger)]">{avatarErr}</p> : null}
              </div>
            </div>
            <form action={profileAction} className={`${SETTINGS_CARD} space-y-5`}>
              <label className="block space-y-2 text-sm">
                <FieldLabel>Отображаемое имя</FieldLabel>
                <input className="input" name="displayName" defaultValue={user.displayName || user.username} maxLength={48} />
              </label>
              <label className="block space-y-2 text-sm">
                <FieldLabel>О себе</FieldLabel>
                <textarea className="input min-h-28 resize-y" name="bio" defaultValue={user.bio || ""} maxLength={500} placeholder="Коротко о вкусах в аниме…" />
              </label>
              <label className="block space-y-2 text-sm">
                <FieldLabel>Аватар по URL (опционально)</FieldLabel>
                <input className="input" name="avatarUrl" defaultValue={localAvatar?.startsWith("http") ? localAvatar : ""} placeholder="https://…" />
              </label>
              <button type="submit" className="btn btn-primary w-full !rounded-xl !px-5" disabled={profilePending}>
                {profilePending ? "Сохранение…" : "Сохранить"}
              </button>
            </form>
            <PublicProfileSettings
              initial={{
                profilePinnedQuote: user.profilePinnedQuote ?? null,
                profilePinnedTitle: user.profilePinnedTitle ?? null,
                profilePinnedSlug: user.profilePinnedSlug ?? null,
                profileAccent: user.profileAccent ?? null,
                profileBannerUrl: user.profileBannerUrl ?? null,
                profileCardSkin: user.profileCardSkin || "poster",
                listActivityVisible: user.listActivityVisible || "friends",
                profilePinnedPartyKind: user.profilePinnedPartyKind ?? null,
                profilePinnedPartyRef: user.profilePinnedPartyRef ?? null,
              }}
              onFeedback={(message, error) => setFeedback({ message, error })}
            />
            <div className="mt-10">
              <p className="mb-4 text-[13px] font-medium tracking-wide text-[var(--muted)]">QR профиля</p>
              <ProfileQrCode url={`https://chetmedia.com/u/${encodeURIComponent(user.username)}`} />
            </div>
          </section>
        ) : null}

        {activeTab === "security" ? (
          <section>
            <SectionHead title="Безопасность">Пароль, email, 2FA, сессии и гостевой режим.</SectionHead>
            <div className="space-y-5">
              <details open className="group rounded-2xl border border-white/[.07] bg-white/[.02]">
                <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-5 font-logo text-lg font-bold text-[var(--muted-2)] marker:hidden sm:px-6">
                  Пароль <span className="text-[var(--muted)] transition group-open:rotate-45">+</span>
                </summary>
                <form action={passAction} className="space-y-5 border-t border-white/[.06] p-5 sm:p-6">
                  <label className="block space-y-2 text-sm">
                    <FieldLabel>Текущий пароль</FieldLabel>
                    <input className="input" type="password" name="currentPassword" required autoComplete="current-password" />
                  </label>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <label className="block space-y-2 text-sm">
                      <FieldLabel>Новый пароль</FieldLabel>
                      <input className="input" type="password" name="newPassword" required autoComplete="new-password" />
                    </label>
                    <label className="block space-y-2 text-sm">
                      <FieldLabel>Повтор нового</FieldLabel>
                      <input className="input" type="password" name="newPasswordConfirm" required autoComplete="new-password" />
                    </label>
                  </div>
                  <button type="submit" className="btn btn-primary !rounded-xl !px-5" disabled={passPending}>
                    {passPending ? "…" : "Обновить пароль"}
                  </button>
                </form>
              </details>
              <details className="group rounded-2xl border border-white/[.07] bg-white/[.02]">
                <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-5 font-logo text-lg font-bold text-[var(--muted-2)] marker:hidden sm:px-6">
                  Email <span className="text-[var(--muted)] transition group-open:rotate-45">+</span>
                </summary>
                <form action={emailAction} className="space-y-5 border-t border-white/[.06] p-5 sm:p-6">
                  <p className="text-sm text-[var(--muted)]">
                    Сейчас: <span className="text-[var(--muted-2)]">{user.email}</span>
                    {user.emailPending ? (
                      <> · ожидает: <span className="text-[var(--accent)]">{user.emailPending}</span></>
                    ) : null}
                  </p>
                  <label className="block space-y-2 text-sm">
                    <FieldLabel>Новый email</FieldLabel>
                    <input className="input" type="email" name="email" required />
                  </label>
                  <label className="block space-y-2 text-sm">
                    <FieldLabel>Пароль для подтверждения</FieldLabel>
                    <input className="input" type="password" name="password" required autoComplete="current-password" />
                  </label>
                  {emailState.confirmUrl ? (
                    <p className="break-all text-sm">
                      <a href={emailState.confirmUrl} className="text-[var(--accent)] hover:underline">{emailState.confirmUrl}</a>
                    </p>
                  ) : null}
                  <button type="submit" className="btn btn-primary !rounded-xl !px-5" disabled={emailPending}>
                    {emailPending ? "…" : "Запросить смену email"}
                  </button>
                </form>
              </details>
              <details className="group rounded-2xl border border-white/[.07] bg-white/[.02]">
                <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-5 font-logo text-lg font-bold text-[var(--muted-2)] marker:hidden sm:px-6">
                  Двухфакторная аутентификация <span className="text-[var(--muted)] transition group-open:rotate-45">+</span>
                </summary>
                <div className="space-y-5 border-t border-white/[.06] p-5 sm:p-6">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--muted)]">
                    <span className="inline-flex items-center gap-2">
                      <StatusDot on={user.totpEnabled} />
                      {user.totpEnabled ? <span className="text-[var(--success)]">включена</span> : <span>выключена</span>}
                    </span>
                    {user.totpEnabled ? <span>· резервных кодов: {user.backupCodesCount}</span> : null}
                  </p>
                  {!user.totpEnabled ? (
                    !totpSetup?.qrDataUrl ? (
                      <button type="button" className="btn btn-primary !rounded-xl !px-5" disabled={totpBusy} onClick={() => void start2fa()}>
                        {totpBusy ? "…" : "Включить 2FA"}
                      </button>
                    ) : (
                      <div className="space-y-5">
                        <div className="inline-block overflow-hidden rounded-2xl border border-white/[.08] bg-white p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={totpSetup.qrDataUrl} alt="QR для 2FA" width={200} height={200} className="block" />
                        </div>
                        <p className="break-all font-mono text-xs leading-relaxed text-[var(--muted)]">Секрет: {totpSetup.secret}</p>
                        <form action={totpConfirmAction} className="space-y-4">
                          <label className="block max-w-[12rem] space-y-2 text-sm">
                            <FieldLabel>Код из приложения</FieldLabel>
                            <input className="input text-center tracking-[0.2em]" name="code" inputMode="numeric" required placeholder="000000" />
                          </label>
                          {totpConfirmState.backupCodes ? <BackupCodesBox codes={totpConfirmState.backupCodes} /> : null}
                          <button type="submit" className="btn btn-primary !rounded-xl !px-5" disabled={totpConfirmPending}>
                            {totpConfirmPending ? "…" : "Подтвердить и включить"}
                          </button>
                        </form>
                      </div>
                    )
                  ) : (
                    <div className="space-y-6">
                      {shownBackupCodes ? <BackupCodesBox codes={shownBackupCodes} /> : null}
                      <form action={disableAction} className="space-y-4">
                        <div className="grid gap-5 sm:grid-cols-2">
                          <label className="block space-y-2 text-sm">
                            <FieldLabel>Пароль</FieldLabel>
                            <input className="input" type="password" name="password" required />
                          </label>
                          <label className="block space-y-2 text-sm">
                            <FieldLabel>Код 2FA</FieldLabel>
                            <input className="input" name="code" inputMode="numeric" required />
                          </label>
                        </div>
                        <button type="submit" className="btn btn-ghost !rounded-xl !px-5 text-sm" disabled={disablePending}>Отключить 2FA</button>
                      </form>
                      <form action={regenAction} className="space-y-4">
                        <label className="block max-w-sm space-y-2 text-sm">
                          <FieldLabel>Пароль для новых резервных кодов</FieldLabel>
                          <input className="input" type="password" name="password" required />
                        </label>
                        <button type="submit" className="btn btn-ghost !rounded-xl !px-5 text-sm" disabled={regenPending}>Сгенерировать новые коды</button>
                      </form>
                    </div>
                  )}
                  <details className="group border-t border-white/[.06] pt-5">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold marker:hidden">
                      Telegram <span className="text-[var(--muted)] transition group-open:rotate-45">+</span>
                    </summary>
                    <div className="pt-4">
                      <h4 className="text-sm font-medium text-[var(--muted-2)]">По коду Telegram</h4>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                        При каждом входе код придёт в личные сообщения бота. Перед включением привяжи Telegram и нажми Start у бота.
                      </p>
                      <form action={telegram2faAction} className="mt-4 flex max-w-md flex-col gap-4 sm:flex-row sm:items-end">
                        <input type="hidden" name="enabled" value={user.telegram2faEnabled ? "false" : "true"} />
                        <label className="block min-w-0 flex-1 space-y-2 text-sm">
                          <FieldLabel>Пароль для подтверждения</FieldLabel>
                          <input className="input" type="password" name="password" required />
                        </label>
                        <button type="submit" className="btn btn-ghost shrink-0 !rounded-xl !px-5 text-sm" disabled={telegram2faPending}>
                          {telegram2faPending ? "…" : user.telegram2faEnabled ? "Отключить" : "Включить"}
                        </button>
                      </form>
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        Статус:{" "}
                        <span className={user.telegram2faEnabled ? "text-[var(--success)]" : undefined}>
                          {user.telegram2faEnabled ? "включена" : "выключена"}
                        </span>
                      </p>
                    </div>
                  </details>
                </div>
              </details>
              <SettingsSessions onFeedback={(message, error) => setFeedback({ message, error })} />
              <SettingsSecurityExtras
                initial={{
                  backupEmail: user.backupEmail ?? null,
                  loginAlertsEnabled: user.loginAlertsEnabled !== false,
                  autoWatchMinutes: user.autoWatchMinutes ?? null,
                  shikimoriDailySync: Boolean(user.shikimoriDailySync),
                }}
                blocks={["backup", "loginAlerts"]}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <SettingsMegaPanel sections={["security"]} />
            </div>
          </section>
        ) : null}

        {activeTab === "lists" ? (
          <section>
            <SectionHead title="Списки">Категории и скрытие стандартных вкладок.</SectionHead>
            <div className="space-y-5">
              <SettingsCard
                title="Стандартные списки"
                description="Скрыть вкладки в «Мой список». Аниме в списках остаются — только навигация."
              >
                <CategoriesManager showDefaults showCategories={false} hideTitles />
              </SettingsCard>
              <SettingsCard
                title="Мои списки"
                description="Свои подборки аниме. Публичные видны на профиле."
              >
                <CategoriesManager showDefaults={false} showCategories hideTitles />
              </SettingsCard>
            </div>
          </section>
        ) : null}

        {activeTab === "data" ? (
          <section>
            <SectionHead title="Данные">Импорт, экспорт, архив и поддержка.</SectionHead>
            <div className="space-y-8">
              <div className="space-y-5">
                <h3 className="text-sm font-semibold tracking-wide text-[var(--muted-2)]">Импорт</h3>
                <div className="grid gap-5 lg:grid-cols-2 lg:gap-6 lg:items-stretch">
                  <ShikimoriImport
                    initialUsername={user.shikimoriUsername}
                    oauthConfigured={user.shikimoriOAuthConfigured}
                    oauthLinked={user.shikimoriOAuthLinked}
                    onFeedback={(message, error) => setFeedback({ message, error })}
                  />
                  <SettingsSecurityExtras
                    initial={{
                      backupEmail: user.backupEmail ?? null,
                      loginAlertsEnabled: user.loginAlertsEnabled !== false,
                      autoWatchMinutes: user.autoWatchMinutes ?? null,
                      shikimoriDailySync: Boolean(user.shikimoriDailySync),
                    }}
                    blocks={["shikimoriSync"]}
                    onFeedback={(message, error) => setFeedback({ message, error })}
                  />
                </div>
                <div className="grid gap-5 lg:grid-cols-2 lg:gap-6 lg:items-stretch">
                  <AnixartListsImport
                    onFeedback={(message, error) => setFeedback({ message, error })}
                    onDiff={() => setImportDiffKey((k) => k + 1)}
                  />
                  <CsvRatingsImport onFeedback={(message, error) => setFeedback({ message, error })} />
                </div>
                <div className="grid gap-5 lg:grid-cols-2 lg:gap-6 lg:items-stretch">
                  <XmlListsImport
                    onFeedback={(message, error) => setFeedback({ message, error })}
                    onDiff={() => setImportDiffKey((k) => k + 1)}
                  />
                </div>
                <ImportDiffPanel refreshKey={importDiffKey} />
              </div>
              <div className="space-y-5">
                <h3 className="text-sm font-semibold tracking-wide text-[var(--muted-2)]">Экспорт</h3>
                <ListExportButtons />
                <SettingsCard
                  title="Архив аккаунта"
                  description="Полный JSON: профиль, прогресс, списки, комментарии, уведомления"
                >
                  <AccountExportButton onFeedback={(message, error) => setFeedback({ message, error })} />
                </SettingsCard>
              </div>
              <SupportTicketForm />
            </div>
          </section>
        ) : null}

        {activeTab === "links" ? (
          <section>
            <SectionHead title="Привязки">Внешние аккаунты и каналы серий.</SectionHead>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:items-stretch lg:gap-6">
              <div className={`${SETTINGS_CARD} flex h-full flex-col gap-5`}>
                <div className="flex items-center gap-3">
                  <ServiceMark service="discord" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--muted-2)]">Discord</p>
                    <p className="text-xs text-[var(--muted)]">
                      {user.discordId ? (
                        <span className="text-[var(--success)]">привязан</span>
                      ) : (
                        "не привязан"
                      )}
                    </p>
                  </div>
                </div>
                <SettingsActionStack>
                  <SettingsActionLink href="/api/auth/discord">
                    {user.discordId ? "Перепривязать" : "Привязать Discord"}
                  </SettingsActionLink>
                  {user.discordId ? (
                    <form
                      className="w-full"
                      action={async () => {
                        await unlinkDiscordAction();
                        router.refresh();
                      }}
                    >
                      <SettingsActionButton variant="ghost" type="submit">
                        Отвязать
                      </SettingsActionButton>
                    </form>
                  ) : null}
                </SettingsActionStack>
              </div>
              <div className={`${SETTINGS_CARD} flex h-full flex-col gap-5`}>
                <div className="flex items-center gap-3">
                  <ServiceMark service="telegram" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--muted-2)]">Telegram</p>
                    <p className="text-xs text-[var(--muted)]">
                      {user.telegramId ? (
                        <span className="text-[var(--success)]">
                          привязан{user.telegramUsername ? ` · @${user.telegramUsername}` : ""}
                        </span>
                      ) : (
                        "не привязан"
                      )}
                    </p>
                  </div>
                </div>
                <SettingsActionStack>
                  <SettingsActionButton
                    onClick={async () => {
                      const result = await createTelegramLinkAction();
                      if (result.deepLink) {
                        window.open(result.deepLink, "_blank", "noopener,noreferrer");
                        router.refresh();
                        return;
                      }
                      setFeedback({
                        message: result.error || "Не удалось создать ссылку",
                        error: true,
                      });
                    }}
                  >
                    {user.telegramId ? "Перепривязать" : "Привязать Telegram"}
                  </SettingsActionButton>
                  {user.telegramId ? (
                    <form
                      className="w-full"
                      action={async () => {
                        await unlinkTelegramAction();
                        router.refresh();
                      }}
                    >
                      <SettingsActionButton variant="ghost" type="submit">
                        Отвязать
                      </SettingsActionButton>
                    </form>
                  ) : null}
                </SettingsActionStack>
              </div>
              <div className={`${SETTINGS_CARD} flex h-full flex-col gap-5 sm:col-span-2 lg:col-span-1`}>
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[.08] text-xs font-bold text-white"
                    aria-hidden
                  >
                    S
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--muted-2)]">Shikimori</p>
                    <p className="text-xs text-[var(--muted)]">
                      {user.shikimoriOAuthLinked || user.shikimoriUsername ? (
                        <span className="text-[var(--success)]">
                          {user.shikimoriOAuthLinked
                            ? "OAuth"
                            : user.shikimoriUsername
                              ? `@${user.shikimoriUsername}`
                              : "указан"}
                        </span>
                      ) : (
                        "не привязан"
                      )}
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Импорт и расписание sync — во вкладке «Данные».
                </p>
                <SettingsActionStack>
                  {user.shikimoriOAuthConfigured ? (
                    <SettingsActionLink href="/api/auth/shikimori">
                      {user.shikimoriOAuthLinked ? "Перепривязать" : "Привязать Shikimori"}
                    </SettingsActionLink>
                  ) : (
                    <Link
                      href="/settings?tab=data"
                      className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm"
                    >
                      Указать username
                    </Link>
                  )}
                </SettingsActionStack>
              </div>
            </div>
            <SettingsCard
              className="mt-6"
              title="Уведомления о новых сериях"
              description="Только для привязанных аккаунтов и тайтлов из «Смотрю», «Пересматриваю» или «В планах»."
            >
              <div className="space-y-2.5">
                <SettingsRow
                  label="Discord"
                  hint={!user.discordId ? "Сначала привяжите аккаунт" : undefined}
                >
                  <div className="flex items-center gap-3">
                    <StatusDot on={user.discordEpisodeNotifications} tone="discord" />
                    <Toggle
                      checked={user.discordEpisodeNotifications}
                      disabled={!user.discordId}
                      onChange={async (checked) => {
                        await updateDiscordEpisodeNotificationsAction(checked);
                        setFeedback({ message: "Настройки Discord обновлены" });
                        router.refresh();
                      }}
                    />
                  </div>
                </SettingsRow>
                <SettingsRow
                  label="Telegram"
                  hint={!user.telegramId ? "Сначала привяжите аккаунт" : undefined}
                >
                  <div className="flex items-center gap-3">
                    <StatusDot on={user.telegramEpisodeNotifications} tone="telegram" />
                    <Toggle
                      checked={user.telegramEpisodeNotifications}
                      disabled={!user.telegramId}
                      onChange={async (checked) => {
                        await updateTelegramEpisodeNotificationsAction(checked);
                        setFeedback({ message: "Настройки Telegram обновлены" });
                        router.refresh();
                      }}
                    />
                  </div>
                </SettingsRow>
                <SettingsRow label="Браузер">
                  <div className="flex items-center gap-3">
                    <StatusDot on={user.browserEpisodeNotifications} tone="browser" />
                    <Toggle
                      checked={user.browserEpisodeNotifications}
                      onChange={async (enabled) => {
                        if (enabled && typeof window !== "undefined" && "Notification" in window) {
                          const perm = await Notification.requestPermission();
                          if (perm !== "granted") {
                            router.refresh();
                            return;
                          }
                        }
                        await updateBrowserEpisodeNotificationsAction(enabled);
                        setFeedback({ message: "Настройки браузерных уведомлений обновлены" });
                        router.refresh();
                      }}
                    />
                  </div>
                </SettingsRow>
              </div>
            </SettingsCard>
          </section>
        ) : null}

        {activeTab === "notifications" ? (
          <section>
            <SectionHead title="Уведомления">Дайджест, тихие часы и каналы серий.</SectionHead>
            <div className="space-y-5">
              <SettingsDigestTile
                notifyDigestEnabled={Boolean(user.notifyDigestEnabled)}
                notifyQuietStartMin={user.notifyQuietStartMin ?? null}
                notifyQuietEndMin={user.notifyQuietEndMin ?? null}
                telegramOn={user.telegramEpisodeNotifications}
                discordOn={user.discordEpisodeNotifications}
                browserOn={user.browserEpisodeNotifications}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <SettingsCard
                title="Напоминания о брошенных"
                description="Сервер периодически напоминает о тайтлах без прогресса. Каналы — во вкладке «Привязки»."
              >
                <Link
                  href="/settings?tab=links"
                  className="btn btn-ghost w-full !rounded-xl !px-4 !py-2.5 text-sm"
                >
                  Каналы серий →
                </Link>
              </SettingsCard>
              <SettingsMegaPanel sections={["extras"]} />
            </div>
          </section>
        ) : null}

        {activeTab === "player" ? (
          <section>
            <SectionHead title="Плеер">Клавиши, трафик, авто-список и чёрный список.</SectionHead>
            <div className="space-y-6">
              <SettingsPlayerKeybinds onFeedback={(message, error) => setFeedback({ message, error })} />
              <SettingsFeaturePackPrefs
                spoilerSafeMode={Boolean(user.spoilerSafeMode)}
                spoilerBlockEndPct={user.spoilerBlockEndPct ?? 8}
                eveningSlotMin={user.eveningSlotMin ?? 180}
                eveningExcludeOngoing={Boolean(user.eveningExcludeOngoing)}
                notifyChannelPriority={user.notifyChannelPriority ?? null}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <SettingsSecurityExtras
                initial={{
                  backupEmail: user.backupEmail ?? null,
                  loginAlertsEnabled: user.loginAlertsEnabled !== false,
                  autoWatchMinutes: user.autoWatchMinutes ?? null,
                  shikimoriDailySync: Boolean(user.shikimoriDailySync),
                }}
                blocks={["autoWatch"]}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <SettingsBlacklist onFeedback={(message, error) => setFeedback({ message, error })} />
              <SettingsMegaPanel sections={["player"]} />
            </div>
          </section>
        ) : null}

        {activeTab === "privacy" ? (
          <section>
            <SectionHead title="Приватность">Кто видит активность и дополнительные профили.</SectionHead>
            <div className="grid gap-5">
              <PrivacySettings initial={user.activityVisible} onFeedback={(message, error) => setFeedback({ message, error })} />
              <SettingsMegaPanel sections={["privacy"]} />
            </div>
          </section>
        ) : null}

        {activeTab === "appearance" ? (
          <section>
            <SectionHead title="Оформление">Плотность, каталог и схлопывание франшиз в поиске.</SectionHead>
            <div className="space-y-6">
              <SettingsDensityToggle
                initial={user.uiDensity || "comfort"}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <QuietCatalogToggle
                initial={Boolean(user.quietCatalog)}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <SettingsFranchiseCollapse
                searchFranchiseCollapse={Boolean(user.searchFranchiseCollapse)}
                onFeedback={(message, error) => setFeedback({ message, error })}
              />
              <p className="text-sm text-[var(--muted)]">
                Баннер и акцент профиля — в{" "}
                <Link href="/settings?tab=profile" className="font-semibold text-[var(--accent)] hover:underline">Профиле</Link>.
              </p>
            </div>
          </section>
        ) : null}
        </div>
      </div>
    </div>
  );
}
