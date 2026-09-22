"use server";

import { and, eq, gt, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  hashPassword,
  validatePassword,
  validateUsername,
  verifyPassword,
} from "@/lib/auth/password";
import { consumeRegistrationOtp } from "@/lib/auth/email-otp";
import { createSession, destroyAllSessions } from "@/lib/auth/session";
import {
  consumeTelegramTwoFactorChallenge,
  createTelegramTwoFactorChallenge,
} from "@/lib/auth/telegram-two-factor";
import { consumeBackupCode, verifyTotpCode } from "@/lib/auth/totp";
import { getDb } from "@/lib/db";
import { passwordResetTokens, users } from "@/lib/db/schema";
import { sendMail, getSmtpConfig } from "@/lib/mail/smtp";
import { absoluteUrl } from "@/lib/site-url";

export type AuthState = {
  error?: string;
  ok?: boolean;
  message?: string;
  resetUrl?: string;
  needs2fa?: boolean;
  pendingUserId?: string;
  pendingChallengeId?: string;
  twoFactorMethod?: "totp" | "telegram";
};

export async function registerAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const passwordConfirm = String(formData.get("passwordConfirm") || "");
  const otpCode = String(formData.get("otpCode") || "").trim();

  if (!email || !email.includes("@")) {
    return { error: "Укажи корректный email" };
  }

  const usernameError = validateUsername(username);
  if (usernameError) return { error: usernameError };

  const passwordError = validatePassword(password);
  if (passwordError) return { error: passwordError };

  if (password !== passwordConfirm) {
    return { error: "Пароли не совпадают" };
  }

  const db = getDb();
  const existing = db
    .select()
    .from(users)
    .where(
      or(
        eq(users.email, email),
        sql`lower(${users.username}) = ${username.toLowerCase()}`,
      ),
    )
    .get();

  if (existing) {
    return { error: "Email или юзернейм уже заняты" };
  }

  const otp = consumeRegistrationOtp(email, otpCode);
  if (!otp.ok) {
    return { error: otp.error };
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  db.insert(users)
    .values({
      id,
      email,
      username,
      passwordHash,
      displayName: username,
      role: "user",
      totpEnabled: false,
      emailVerifiedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  await createSession(id);
  redirect("/");
}

export async function loginAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const login = String(formData.get("login") || "").trim();
  const password = String(formData.get("password") || "");
  const totpCode = String(formData.get("totpCode") || "").trim();
  const pendingUserId = String(formData.get("pendingUserId") || "").trim();
  const pendingChallengeId = String(formData.get("pendingChallengeId") || "").trim();

  if (pendingChallengeId && totpCode) {
    const userId = consumeTelegramTwoFactorChallenge(pendingChallengeId, totpCode);
    if (!userId) {
      return {
        error: "Неверный или истёкший код Telegram",
        needs2fa: true,
        pendingChallengeId,
        twoFactorMethod: "telegram",
      };
    }
    const user = getDb().select().from(users).where(eq(users.id, userId)).get();
    if (!user || user.banned || !user.telegram2faEnabled) {
      return { error: "Сессия 2FA истекла — войди снова" };
    }
    await createSession(user.id);
    redirect("/");
  }

  // Second step: 2FA after password already verified.
  if (pendingUserId && totpCode) {
    const db = getDb();
    const user = db.select().from(users).where(eq(users.id, pendingUserId)).get();
    if (!user || !user.totpEnabled || !user.totpSecret) {
      return { error: "Сессия 2FA истекла — войди снова" };
    }
    if (user.banned) {
      return { error: "Аккаунт заблокирован. Обратитесь к администрации." };
    }

    const okTotp = verifyTotpCode(user.totpSecret, totpCode);
    if (okTotp) {
      await createSession(user.id);
      redirect("/");
    }

    const nextBackup = consumeBackupCode(user.totpBackupCodes, totpCode);
    if (nextBackup !== null) {
      db.update(users)
        .set({ totpBackupCodes: nextBackup, updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .run();
      await createSession(user.id);
      redirect("/");
    }

    return {
      error: "Неверный код 2FA",
      needs2fa: true,
      pendingUserId: user.id,
      twoFactorMethod: "totp",
    };
  }

  if (!login || !password) {
    return { error: "Заполни логин и пароль" };
  }

  const db = getDb();
  const normalized = login.toLowerCase();
  const user = db
    .select()
    .from(users)
    .where(
      or(
        eq(users.email, normalized),
        sql`lower(${users.username}) = ${normalized}`,
      ),
    )
    .get();

  if (!user) {
    return { error: "Неверный логин или пароль" };
  }

  if (user.banned) {
    return { error: "Аккаунт заблокирован. Обратитесь к администрации." };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return { error: "Неверный логин или пароль" };
  }

  if (user.telegram2faEnabled && user.telegramId) {
    const challenge = await createTelegramTwoFactorChallenge({
      userId: user.id,
      telegramId: user.telegramId,
    });
    if (challenge.error) return { error: challenge.error };
    return {
      needs2fa: true,
      pendingChallengeId: challenge.id,
      twoFactorMethod: "telegram",
      message: "Код отправлен в Telegram.",
    };
  }

  if (user.totpEnabled && user.totpSecret) {
    return {
      needs2fa: true,
      pendingUserId: user.id,
      twoFactorMethod: "totp",
      message: "Введи код из приложения-аутентификатора",
    };
  }

  await createSession(user.id);
  redirect("/");
}

export async function forgotPasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase();
  if (!email.includes("@")) return { error: "Укажи корректный email" };

  const db = getDb();
  const user = db.select().from(users).where(eq(users.email, email)).get();

  // Always show success-ish message to avoid email enumeration, but for local
  // dev we return the reset link when the user exists.
  if (!user) {
    return {
      ok: true,
      message: "Если аккаунт существует, ссылка для сброса будет доступна.",
    };
  }

  const now = new Date();
  const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);

  db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id)).run();
  db.insert(passwordResetTokens)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      token,
      expiresAt,
      createdAt: now,
    })
    .run();

  const resetUrl = absoluteUrl(`/reset-password?token=${token}`);
  const smtpReady = Boolean(getSmtpConfig());

  if (smtpReady) {
    try {
      await sendMail({
        to: user.email,
        subject: "Сброс пароля ChetMedia",
        text: `Перейди по ссылке для сброса пароля (действует 1 час):\n${resetUrl}`,
        html: `<p>Перейди по ссылке для сброса пароля (действует 1 час):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
      });
      return {
        ok: true,
        message: "Если аккаунт существует, письмо со ссылкой отправлено на email.",
      };
    } catch {
      if (process.env.NODE_ENV === "production") {
        return {
          ok: true,
          message: "Если аккаунт существует, письмо со ссылкой отправлено на email.",
        };
      }
    }
  }

  return {
    ok: true,
    message: smtpReady
      ? "Если аккаунт существует, письмо со ссылкой отправлено на email."
      : "Ссылка для сброса (SMTP не настроен, локально):",
    resetUrl: smtpReady ? undefined : resetUrl,
  };
}

export async function resetPasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const token = String(formData.get("token") || "").trim();
  const password = String(formData.get("password") || "");
  const passwordConfirm = String(formData.get("passwordConfirm") || "");

  if (!token) return { error: "Нет токена сброса" };
  const passwordError = validatePassword(password);
  if (passwordError) return { error: passwordError };
  if (password !== passwordConfirm) return { error: "Пароли не совпадают" };

  const db = getDb();
  const now = new Date();
  const row = db
    .select()
    .from(passwordResetTokens)
    .where(
      and(eq(passwordResetTokens.token, token), gt(passwordResetTokens.expiresAt, now)),
    )
    .get();

  if (!row) return { error: "Ссылка недействительна или истекла" };

  const target = db.select().from(users).where(eq(users.id, row.userId)).get();
  if (target?.banned) {
    return { error: "Аккаунт заблокирован. Обратитесь к администрации." };
  }

  const passwordHash = await hashPassword(password);
  db.update(users)
    .set({ passwordHash, updatedAt: now })
    .where(eq(users.id, row.userId))
    .run();
  db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, row.userId)).run();
  // Password reset must revoke every existing session, then mint a fresh one.
  destroyAllSessions(row.userId);
  await createSession(row.userId);
  redirect("/");
}
