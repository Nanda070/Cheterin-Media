"use server";

import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/auth/password";
import { destroyAllSessions, getCurrentUser } from "@/lib/auth/session";
import { createTelegramLinkCode } from "@/lib/auth/telegram-link";
import {
  generateBackupCodes,
  generateTotpSecret,
  getTotpQrDataUrl,
  parseBackupCodes,
  verifyTotpCode,
} from "@/lib/auth/totp";
import { getDb } from "@/lib/db";
import { emailChangeTokens, users } from "@/lib/db/schema";

export type SettingsState = {
  error?: string;
  ok?: boolean;
  message?: string;
  confirmUrl?: string;
  qrDataUrl?: string;
  secret?: string;
  backupCodes?: string[];
};

export async function updateProfileAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const displayName = String(formData.get("displayName") || "").trim().slice(0, 48);
  const bio = String(formData.get("bio") || "").trim().slice(0, 500);
  const avatarUrlRaw = String(formData.get("avatarUrl") || "").trim();

  let avatarUrl: string | null = user.avatarUrl;
  if (avatarUrlRaw) {
    if (!/^https?:\/\//i.test(avatarUrlRaw) && !avatarUrlRaw.startsWith("/api/avatar/")) {
      return { error: "Аватар: укажи http(s) URL или загрузи файл" };
    }
    avatarUrl = avatarUrlRaw.slice(0, 500);
  }

  getDb()
    .update(users)
    .set({
      displayName: displayName || user.username,
      bio: bio || null,
      avatarUrl,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  return { ok: true, message: "Профиль сохранён" };
}

export async function clearAvatarAction(): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  getDb()
    .update(users)
    .set({ avatarUrl: null, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  return { ok: true, message: "Аватар удалён" };
}

export async function changePasswordAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const currentPassword = String(formData.get("currentPassword") || "");
  const newPassword = String(formData.get("newPassword") || "");
  const newPasswordConfirm = String(formData.get("newPasswordConfirm") || "");

  if (!currentPassword || !newPassword) {
    return { error: "Заполни текущий и новый пароль" };
  }

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) return { error: "Текущий пароль неверный" };

  const passwordError = validatePassword(newPassword);
  if (passwordError) return { error: passwordError };
  if (newPassword !== newPasswordConfirm) return { error: "Пароли не совпадают" };

  const passwordHash = await hashPassword(newPassword);
  getDb()
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  // Invalidate other devices; keep this browser's session.
  destroyAllSessions(user.id, { keepSessionId: user.sessionId });

  return { ok: true, message: "Пароль обновлён" };
}

export async function requestEmailChangeAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") || "");

  if (!email.includes("@")) return { error: "Укажи корректный email" };
  if (email === user.email) return { error: "Это уже твой email" };

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return { error: "Пароль неверный" };

  const db = getDb();
  const taken = db
    .select()
    .from(users)
    .where(or(eq(users.email, email), eq(users.emailPending, email)))
    .get();
  if (taken && taken.id !== user.id) {
    return { error: "Email уже занят" };
  }

  const now = new Date();
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);

  db.delete(emailChangeTokens).where(eq(emailChangeTokens.userId, user.id)).run();
  db.insert(emailChangeTokens)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      email,
      token,
      expiresAt,
      createdAt: now,
    })
    .run();

  db.update(users)
    .set({ emailPending: email, updatedAt: now })
    .where(eq(users.id, user.id))
    .run();

  const confirmUrl = `/settings/confirm-email?token=${token}`;
  return {
    ok: true,
    message:
      "Письмо не отправляется локально — подтверди по ссылке ниже. Старый email работает до подтверждения.",
    confirmUrl,
  };
}

export async function confirmEmailChangeAction(token: string): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const db = getDb();
  const now = new Date();
  const row = db
    .select()
    .from(emailChangeTokens)
    .where(and(eq(emailChangeTokens.token, token), eq(emailChangeTokens.userId, user.id)))
    .get();

  if (!row || row.expiresAt.getTime() < now.getTime()) {
    return { error: "Ссылка недействительна или истекла" };
  }

  const taken = db.select().from(users).where(eq(users.email, row.email)).get();
  if (taken && taken.id !== user.id) {
    return { error: "Email уже занят" };
  }

  db.update(users)
    .set({
      email: row.email,
      emailPending: null,
      emailVerifiedAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, user.id))
    .run();
  db.delete(emailChangeTokens).where(eq(emailChangeTokens.userId, user.id)).run();

  revalidatePath("/settings");
  return { ok: true, message: "Email обновлён" };
}

export async function startTotpSetupAction(): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  if (user.totpEnabled) return { error: "2FA уже включена" };

  const secret = generateTotpSecret();
  getDb()
    .update(users)
    .set({ totpSecret: secret, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  const qrDataUrl = await getTotpQrDataUrl(secret, user.email);
  return {
    ok: true,
    message: "Отсканируй QR в приложении и подтверди кодом",
    qrDataUrl,
    secret,
  };
}

export async function confirmTotpSetupAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const code = String(formData.get("code") || "").trim();
  const fresh = getDb().select().from(users).where(eq(users.id, user.id)).get();
  if (!fresh?.totpSecret) return { error: "Сначала начни настройку 2FA" };

  if (!verifyTotpCode(fresh.totpSecret, code)) {
    return { error: "Неверный код — попробуй ещё раз" };
  }

  const backupCodes = generateBackupCodes();
  getDb()
    .update(users)
    .set({
      totpEnabled: true,
      totpBackupCodes: JSON.stringify(backupCodes),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return {
    ok: true,
    message: "2FA включена. Сохрани резервные коды — каждый можно использовать один раз.",
    backupCodes,
  };
}

export async function disableTotpAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  const password = String(formData.get("password") || "");
  const code = String(formData.get("code") || "").trim();

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return { error: "Пароль неверный" };

  const fresh = getDb().select().from(users).where(eq(users.id, user.id)).get();
  if (!fresh?.totpEnabled || !fresh.totpSecret) {
    return { error: "2FA не включена" };
  }

  if (!verifyTotpCode(fresh.totpSecret, code)) {
    return { error: "Неверный код 2FA" };
  }

  getDb()
    .update(users)
    .set({
      totpEnabled: false,
      totpSecret: null,
      totpBackupCodes: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return { ok: true, message: "2FA отключена" };
}

export async function regenerateBackupCodesAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  if (!user.totpEnabled || !user.totpSecret) return { error: "2FA не включена" };

  const password = String(formData.get("password") || "");
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return { error: "Пароль неверный" };

  const backupCodes = generateBackupCodes();
  getDb()
    .update(users)
    .set({
      totpBackupCodes: JSON.stringify(backupCodes),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  return {
    ok: true,
    message: "Новые резервные коды. Старые больше не действуют.",
    backupCodes,
  };
}

export async function unlinkDiscordAction(): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  getDb()
    .update(users)
    .set({ discordId: null, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return { ok: true, message: "Discord отвязан" };
}

export async function unlinkTelegramAction(): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  getDb()
    .update(users)
    .set({
      telegramId: null,
      telegramUsername: null,
      telegram2faEnabled: false,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return { ok: true, message: "Telegram отвязан" };
}

/** Create a one-time bot deep link — Telegram is bound via /start, not Login Widget. */
export async function createTelegramLinkAction(): Promise<
  SettingsState & { deepLink?: string }
> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  const created = createTelegramLinkCode(user.id);
  if (!created) {
    return { error: "Telegram-бот не настроен на сервере" };
  }
  return {
    ok: true,
    deepLink: created.deepLink,
    message: "Открой бота по ссылке и нажми Start — аккаунт привяжется без входа через Telegram.",
  };
}

export async function updateTelegramEpisodeNotificationsAction(
  enabled: boolean,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  if (enabled && !user.telegramId) {
    return { error: "Сначала привяжи Telegram" };
  }

  getDb()
    .update(users)
    .set({ telegramEpisodeNotifications: enabled, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return {
    ok: true,
    message: enabled ? "Уведомления Telegram включены" : "Уведомления Telegram выключены",
  };
}

export async function updateDiscordEpisodeNotificationsAction(
  enabled: boolean,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  if (enabled && !user.discordId) {
    return { error: "Сначала привяжи Discord" };
  }

  getDb()
    .update(users)
    .set({ discordEpisodeNotifications: enabled, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return {
    ok: true,
    message: enabled ? "Уведомления Discord включены" : "Уведомления Discord выключены",
  };
}

export async function updateBrowserEpisodeNotificationsAction(
  enabled: boolean,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };

  getDb()
    .update(users)
    .set({ browserEpisodeNotifications: enabled, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  revalidatePath("/settings");
  return {
    ok: true,
    message: enabled
      ? "Браузерные уведомления включены"
      : "Браузерные уведомления выключены",
  };
}

export async function setTelegramTwoFactorAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Нужен вход" };
  const enabled = String(formData.get("enabled") || "") === "true";
  const password = String(formData.get("password") || "");
  if (!(await verifyPassword(password, user.passwordHash))) return { error: "Пароль неверный" };
  if (enabled && !user.telegramId) {
    return { error: "Сначала привяжи Telegram на вкладке «Привязки»" };
  }

  getDb()
    .update(users)
    .set({ telegram2faEnabled: enabled, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();
  revalidatePath("/settings");
  return { ok: true, message: enabled ? "2FA по коду Telegram включена" : "2FA по коду Telegram отключена" };
}

export async function getBackupCodesCount(): Promise<number> {
  const user = await getCurrentUser();
  if (!user) return 0;
  return parseBackupCodes(user.totpBackupCodes).length;
}

/** Used by confirm-email page. */
export async function confirmEmailAndRedirect(token: string) {
  const result = await confirmEmailChangeAction(token);
  if (result.ok) redirect("/settings?email=ok");
  redirect(`/settings?email=error&msg=${encodeURIComponent(result.error || "error")}`);
}
