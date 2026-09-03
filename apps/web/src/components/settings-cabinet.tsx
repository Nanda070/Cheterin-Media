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
import { ListExportButtons } from "@/components/list-export-buttons";
import { PrivacySettings, ShikimoriImport } from "@/components/settings-privacy";
import { SeasonRecapCard } from "@/components/season-recap-card";
import {
  SETTINGS_TABS,
  type SettingsTabId,
} from "@/lib/settings/tabs";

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
  };
  emailFlash?: "ok" | "error" | null;
  emailMsg?: string | null;
  activeTab: SettingsTabId;
};

function Flash({ state }: { state: SettingsState }) {
  if (state.error) {
    return (
      <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/[.08] px-3.5 py-2.5 text-sm text-[var(--danger)]">
        {state.error}
      </p>
    );
  }
  if (state.ok && state.message) {
    return (
      <p className="rounded-xl border border-[var(--success)]/25 bg-[var(--success)]/[.08] px-3.5 py-2.5 text-sm text-[var(--success)]">
        {state.message}
      </p>
    );
  }
  return null;
}

function SectionHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="mb-6 md:mb-7">
      <h2 className="font-logo text-[1.65rem] font-extrabold tracking-tight md:text-3xl">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--muted)]">{children}</p>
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

function BackupCodesBox({ codes }: { codes: string[] }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[.12] bg-white/[.02] p-4">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
        Резервные коды
      </p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[13px] text-[var(--muted-2)]">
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

function SettingsNav({
  activeTab,
  emailFlash,
  emailMsg,
}: {
  activeTab: SettingsTabId;
  emailFlash?: "ok" | "error" | null;
  emailMsg?: string | null;
}) {
  return (
    <>
      {/* Mobile / tablet: horizontal pills */}
      <nav
        className="mb-8 -mx-1 overflow-x-auto overscroll-x-contain px-1 pb-1 [-webkit-overflow-scrolling:touch] lg:hidden"
        aria-label="Разделы настроек"
      >
        <ul className="flex w-max gap-1.5">
          {SETTINGS_TABS.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <li key={tab.id}>
                <Link
                  href={tabHref(tab.id, emailFlash, emailMsg)}
                  scroll={false}
                  className={`flex min-h-11 items-center whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition ${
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

      {/* Desktop: sticky right panel */}
      <aside className="hidden lg:block lg:w-[11.5rem] lg:shrink-0 xl:w-48">
        <nav
          className="sticky top-24 space-y-1"
          aria-label="Разделы настроек"
        >
          <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/30">
            Разделы
          </p>
          <ul className="space-y-0.5">
            {SETTINGS_TABS.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <li key={tab.id}>
                  <Link
                    href={tabHref(tab.id, emailFlash, emailMsg)}
                    scroll={false}
                    className={`group relative flex items-center rounded-xl px-3 py-2 text-sm font-semibold transition ${
                      active
                        ? "text-white"
                        : "text-[var(--muted)] hover:bg-white/[.04] hover:text-white"
                    }`}
                  >
                    <span
                      className={`absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full transition ${
                        active
                          ? "bg-[var(--accent)]"
                          : "bg-transparent group-hover:bg-white/15"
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
    </>
  );
}

export function SettingsCabinet({ user, emailFlash, emailMsg, activeTab }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);
  const [localAvatar, setLocalAvatar] = useState(user.avatarUrl);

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

  useEffect(() => {
    if (totpConfirmState.ok && totpConfirmState.backupCodes) {
      setShownBackupCodes(totpConfirmState.backupCodes);
      router.refresh();
    }
  }, [totpConfirmState, router]);

  useEffect(() => {
    if (regenState.backupCodes) setShownBackupCodes(regenState.backupCodes);
  }, [regenState]);

  useEffect(() => {
    if (disableState.ok) {
      setShownBackupCodes(null);
      setTotpSetup(null);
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
      router.refresh();
    } catch {
      setAvatarErr("Ошибка сети");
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

  return (
    <div className="mx-auto flex max-w-3xl flex-col pb-8 lg:max-w-5xl lg:flex-row lg:items-start lg:gap-12 xl:gap-16">
      <SettingsNav activeTab={activeTab} emailFlash={emailFlash} emailMsg={emailMsg} />

      <div className="min-w-0 flex-1 lg:order-first">
        {activeTab === "profile" ? (
          <section>
            <SectionHead title="Профиль">
              Аватар, имя и описание — как тебя видят на публичной странице.
            </SectionHead>

            <SeasonRecapCard />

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
                <p className="text-sm text-[var(--muted)]">
                  JPG, PNG, WEBP или GIF · до 2 МБ
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-primary !rounded-xl !px-4 !py-2.5 text-sm"
                    disabled={avatarBusy}
                    onClick={() => fileRef.current?.click()}
                  >
                    {avatarBusy ? "Загрузка…" : "Загрузить"}
                  </button>
                  {localAvatar ? (
                    <form
                      action={async () => {
                        await clearAvatarAction();
                        setLocalAvatar(null);
                        router.refresh();
                      }}
                    >
                      <button
                        type="submit"
                        className="btn btn-ghost !rounded-xl !px-4 !py-2.5 text-sm"
                      >
                        Убрать
                      </button>
                    </form>
                  ) : null}
                </div>
                {avatarErr ? <p className="text-sm text-[var(--danger)]">{avatarErr}</p> : null}
              </div>
            </div>

            <form action={profileAction} className="space-y-4">
              <label className="block space-y-1.5 text-sm">
                <FieldLabel>Отображаемое имя</FieldLabel>
                <input
                  className="input"
                  name="displayName"
                  defaultValue={user.displayName || user.username}
                  maxLength={48}
                />
              </label>
              <label className="block space-y-1.5 text-sm">
                <FieldLabel>О себе</FieldLabel>
                <textarea
                  className="input min-h-28 resize-y"
                  name="bio"
                  defaultValue={user.bio || ""}
                  maxLength={500}
                  placeholder="Коротко о вкусах в аниме…"
                />
              </label>
              <label className="block space-y-1.5 text-sm">
                <FieldLabel>Аватар по URL (опционально)</FieldLabel>
                <input
                  className="input"
                  name="avatarUrl"
                  defaultValue={localAvatar?.startsWith("http") ? localAvatar : ""}
                  placeholder="https://…"
                />
              </label>
              <Flash state={profileState} />
              <button
                type="submit"
                className="btn btn-primary !rounded-xl !px-5"
                disabled={profilePending}
              >
                {profilePending ? "Сохранение…" : "Сохранить"}
              </button>
            </form>
          </section>
        ) : null}

        {activeTab === "security" ? (
          <section>
            <SectionHead title="Безопасность">
              Пароль, смена email и двухфакторная аутентификация.
            </SectionHead>

            <div className="space-y-10 md:space-y-12">
              <form action={passAction} className="space-y-4">
                <h3 className="font-logo text-lg font-bold tracking-tight text-[var(--muted-2)]">
                  Пароль
                </h3>
                <label className="block space-y-1.5 text-sm">
                  <FieldLabel>Текущий пароль</FieldLabel>
                  <input
                    className="input"
                    type="password"
                    name="currentPassword"
                    required
                    autoComplete="current-password"
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-sm">
                    <FieldLabel>Новый пароль</FieldLabel>
                    <input
                      className="input"
                      type="password"
                      name="newPassword"
                      required
                      autoComplete="new-password"
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm">
                    <FieldLabel>Повтор нового</FieldLabel>
                    <input
                      className="input"
                      type="password"
                      name="newPasswordConfirm"
                      required
                      autoComplete="new-password"
                    />
                  </label>
                </div>
                <Flash state={passState} />
                <button
                  type="submit"
                  className="btn btn-primary !rounded-xl !px-5"
                  disabled={passPending}
                >
                  {passPending ? "…" : "Обновить пароль"}
                </button>
              </form>

              <div className="h-px bg-white/[.05]" />

              <form action={emailAction} className="space-y-4">
                <div>
                  <h3 className="font-logo text-lg font-bold tracking-tight text-[var(--muted-2)]">
                    Email
                  </h3>
                  <p className="mt-1.5 text-sm text-[var(--muted)]">
                    Сейчас: <span className="text-[var(--muted-2)]">{user.email}</span>
                    {user.emailPending ? (
                      <>
                        {" "}
                        · ожидает:{" "}
                        <span className="text-[var(--accent)]">{user.emailPending}</span>
                      </>
                    ) : null}
                  </p>
                </div>
                {emailFlash === "ok" ? (
                  <p className="text-sm text-[var(--success)]">Email подтверждён и обновлён.</p>
                ) : null}
                {emailFlash === "error" ? (
                  <p className="text-sm text-[var(--danger)]">
                    {emailMsg || "Не удалось подтвердить email"}
                  </p>
                ) : null}
                <label className="block space-y-1.5 text-sm">
                  <FieldLabel>Новый email</FieldLabel>
                  <input className="input" type="email" name="email" required />
                </label>
                <label className="block space-y-1.5 text-sm">
                  <FieldLabel>Пароль для подтверждения</FieldLabel>
                  <input
                    className="input"
                    type="password"
                    name="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
                <Flash state={emailState} />
                {emailState.confirmUrl ? (
                  <p className="break-all text-sm">
                    <a href={emailState.confirmUrl} className="text-[var(--accent)] hover:underline">
                      {emailState.confirmUrl}
                    </a>
                  </p>
                ) : null}
                <button
                  type="submit"
                  className="btn btn-primary !rounded-xl !px-5"
                  disabled={emailPending}
                >
                  {emailPending ? "…" : "Запросить смену email"}
                </button>
              </form>

              <div className="h-px bg-white/[.05]" />

              <div className="space-y-4">
                <div>
                  <h3 className="font-logo text-lg font-bold tracking-tight text-[var(--muted-2)]">
                    Двухфакторная аутентификация
                  </h3>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--muted)]">
                    <span className="inline-flex items-center gap-2">
                      <StatusDot on={user.totpEnabled} />
                      {user.totpEnabled ? (
                        <span className="text-[var(--success)]">включена</span>
                      ) : (
                        <span>выключена</span>
                      )}
                    </span>
                    {user.totpEnabled ? (
                      <span className="text-[var(--muted)]">
                        · резервных кодов: {user.backupCodesCount}
                      </span>
                    ) : null}
                  </p>
                </div>

                {!user.totpEnabled ? (
                  <>
                    {!totpSetup?.qrDataUrl ? (
                      <button
                        type="button"
                        className="btn btn-primary !rounded-xl !px-5"
                        disabled={totpBusy}
                        onClick={() => void start2fa()}
                      >
                        {totpBusy ? "…" : "Включить 2FA"}
                      </button>
                    ) : (
                      <div className="space-y-4">
                        <div className="inline-block overflow-hidden rounded-2xl border border-white/[.08] bg-white p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={totpSetup.qrDataUrl}
                            alt="QR для 2FA"
                            width={200}
                            height={200}
                            className="block"
                          />
                        </div>
                        <p className="break-all font-mono text-xs leading-relaxed text-[var(--muted)]">
                          Секрет: {totpSetup.secret}
                        </p>
                        <form action={totpConfirmAction} className="space-y-3">
                          <label className="block max-w-[12rem] space-y-1.5 text-sm">
                            <FieldLabel>Код из приложения</FieldLabel>
                            <input
                              className="input text-center tracking-[0.2em]"
                              name="code"
                              inputMode="numeric"
                              required
                              placeholder="000000"
                            />
                          </label>
                          <Flash state={totpConfirmState} />
                          {totpConfirmState.backupCodes ? (
                            <BackupCodesBox codes={totpConfirmState.backupCodes} />
                          ) : null}
                          <button
                            type="submit"
                            className="btn btn-primary !rounded-xl !px-5"
                            disabled={totpConfirmPending}
                          >
                            {totpConfirmPending ? "…" : "Подтвердить и включить"}
                          </button>
                        </form>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-6">
                    {shownBackupCodes ? <BackupCodesBox codes={shownBackupCodes} /> : null}
                    <form action={disableAction} className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block space-y-1.5 text-sm">
                          <FieldLabel>Пароль</FieldLabel>
                          <input className="input" type="password" name="password" required />
                        </label>
                        <label className="block space-y-1.5 text-sm">
                          <FieldLabel>Код 2FA</FieldLabel>
                          <input
                            className="input"
                            name="code"
                            inputMode="numeric"
                            required
                          />
                        </label>
                      </div>
                      <Flash state={disableState} />
                      <button
                        type="submit"
                        className="btn btn-ghost !rounded-xl !px-5 text-sm"
                        disabled={disablePending}
                      >
                        Отключить 2FA
                      </button>
                    </form>
                    <form action={regenAction} className="space-y-3">
                      <label className="block max-w-sm space-y-1.5 text-sm">
                        <FieldLabel>Пароль для новых резервных кодов</FieldLabel>
                        <input className="input" type="password" name="password" required />
                      </label>
                      <Flash state={regenState} />
                      <button
                        type="submit"
                        className="btn btn-ghost !rounded-xl !px-5 text-sm"
                        disabled={regenPending}
                      >
                        Сгенерировать новые коды
                      </button>
                    </form>
                  </div>
                )}
                <div className="border-t border-white/[.06] pt-5">
                  <h4 className="text-sm font-semibold">По коду Telegram</h4>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    При каждом входе код придёт в личные сообщения бота. Перед включением привяжи
                    Telegram и нажми Start у бота.
                  </p>
                  <form action={telegram2faAction} className="mt-3 flex max-w-md flex-col gap-3 sm:flex-row sm:items-end">
                    <input type="hidden" name="enabled" value={user.telegram2faEnabled ? "false" : "true"} />
                    <label className="block min-w-0 flex-1 space-y-1.5 text-sm">
                      <FieldLabel>Пароль для подтверждения</FieldLabel>
                      <input className="input" type="password" name="password" required />
                    </label>
                    <button
                      type="submit"
                      className="btn btn-ghost shrink-0 !rounded-xl !px-5 text-sm"
                      disabled={telegram2faPending}
                    >
                      {telegram2faPending
                        ? "…"
                        : user.telegram2faEnabled
                          ? "Отключить"
                          : "Включить"}
                    </button>
                  </form>
                  <Flash state={telegram2faState} />
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    Статус:{" "}
                    <span className={user.telegram2faEnabled ? "text-[var(--success)]" : undefined}>
                      {user.telegram2faEnabled ? "включена" : "выключена"}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === "lists" ? (
          <section>
            <SectionHead title="Списки">
              Стандартные статусы и свои списки — одно и то же. На тайтле: «В список».
            </SectionHead>
            <PrivacySettings initial={user.activityVisible} />
            <ShikimoriImport
              initialUsername={user.shikimoriUsername}
              oauthConfigured={user.shikimoriOAuthConfigured}
              oauthLinked={user.shikimoriOAuthLinked}
            />
            <div className="mb-8 rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
              <p className="mb-2 text-[13px] font-medium tracking-wide text-[var(--muted)]">
                Экспорт
              </p>
              <ListExportButtons />
            </div>
            <CategoriesManager showDefaults showCategories />
          </section>
        ) : null}

        {activeTab === "links" ? (
          <section>
            <SectionHead title="Привязки">Внешние аккаунты для входа.</SectionHead>

            <div className="flex flex-col gap-4 border-b border-white/[.06] pb-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2.5 text-sm text-[var(--muted)]">
                <StatusDot on={Boolean(user.discordId)} tone="discord" />
                <span>
                  Discord:{" "}
                  {user.discordId ? (
                    <span className="text-[var(--success)]">привязан</span>
                  ) : (
                    <span className="text-[var(--muted-2)]">не привязан</span>
                  )}
                </span>
              </p>
              <div className="flex flex-nowrap items-center gap-2">
                <a href="/api/auth/discord" className="btn btn-primary !rounded-xl !px-5 text-sm">
                  {user.discordId ? "Перепривязать" : "Привязать Discord"}
                </a>
                {user.discordId ? (
                  <form
                    action={async () => {
                      await unlinkDiscordAction();
                      router.refresh();
                    }}
                  >
                    <button type="submit" className="btn btn-ghost !rounded-xl !px-5 text-sm">
                      Отвязать
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-4 border-b border-white/[.06] py-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2.5 text-sm text-[var(--muted)]">
                <StatusDot on={Boolean(user.telegramId)} tone="telegram" />
                <span>
                  Telegram:{" "}
                  {user.telegramId ? (
                    <span className="text-[var(--success)]">
                      привязан{user.telegramUsername ? ` · @${user.telegramUsername}` : ""}
                    </span>
                  ) : (
                    <span className="text-[var(--muted-2)]">не привязан</span>
                  )}
                </span>
              </p>
              <div className="flex flex-nowrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-primary !rounded-xl !px-5 text-sm"
                  onClick={async () => {
                    const result = await createTelegramLinkAction();
                    if (result.deepLink) {
                      window.open(result.deepLink, "_blank", "noopener,noreferrer");
                      router.refresh();
                      return;
                    }
                    window.alert(result.error || "Не удалось создать ссылку");
                  }}
                >
                  {user.telegramId ? "Перепривязать" : "Привязать Telegram"}
                </button>
                {user.telegramId ? (
                  <form
                    action={async () => {
                      await unlinkTelegramAction();
                      router.refresh();
                    }}
                  >
                    <button type="submit" className="btn btn-ghost !rounded-xl !px-5 text-sm">
                      Отвязать
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-4 pt-5">
              <div>
                <p className="text-sm font-medium">Уведомления о новых сериях</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Только для привязанных аккаунтов и тайтлов из «Смотрю», «Пересматриваю» или «В
                  планах».
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--muted)]">
                <StatusDot on={user.discordEpisodeNotifications} tone="discord" />
                <input
                  type="checkbox"
                  checked={user.discordEpisodeNotifications}
                  disabled={!user.discordId}
                  onChange={async (event) => {
                    await updateDiscordEpisodeNotificationsAction(event.target.checked);
                    router.refresh();
                  }}
                />
                Discord
              </label>
              <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--muted)]">
                <StatusDot on={user.telegramEpisodeNotifications} tone="telegram" />
                <input
                  type="checkbox"
                  checked={user.telegramEpisodeNotifications}
                  disabled={!user.telegramId}
                  onChange={async (event) => {
                    await updateTelegramEpisodeNotificationsAction(event.target.checked);
                    router.refresh();
                  }}
                />
                Telegram
              </label>
              <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--muted)]">
                <StatusDot on={user.browserEpisodeNotifications} tone="browser" />
                <input
                  type="checkbox"
                  checked={user.browserEpisodeNotifications}
                  onChange={async (event) => {
                    const enabled = event.target.checked;
                    if (enabled && typeof window !== "undefined" && "Notification" in window) {
                      const perm = await Notification.requestPermission();
                      if (perm !== "granted") {
                        router.refresh();
                        return;
                      }
                    }
                    await updateBrowserEpisodeNotificationsAction(enabled);
                    router.refresh();
                  }}
                />
                Браузер (всплывающие)
              </label>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
