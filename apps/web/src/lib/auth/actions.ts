"use server";

import { and, eq, gt, or, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  hashPassword,
  validatePassword,
  validateUsername,
  verifyPassword,
} from "@/lib/auth/password";
import { consumeRegistrationOtp } from "@/lib/auth/email-otp";
import {
  consumeLoginTotpChallenge,
  createLoginTotpChallenge,
} from "@/lib/auth/login-totp-challenge";
import { createSession, destroyAllSessions } from "@/lib/auth/session";
import { safeAuthNext } from "@/lib/auth/safe-next";
import {
  consumeTelegramTwoFactorChallenge,
  createTelegramTwoFactorChallenge,
} from "@/lib/auth/telegram-two-factor";
import { getDb } from "@/lib/db";
import { passwordResetTokens, users } from "@/lib/db/schema";
import {
  LOGIN_ACCOUNT_FAIL_RATE,
  LOGIN_IP_RATE,
  allowRateLimit,
  clientIpFromHeaderList,
  isRateLimited,
} from "@/lib/http/rate-limit";
import { sendMail, getSmtpConfig } from "@/lib/mail/smtp";
import { absoluteUrl } from "@/lib/site-url";

function authNextFromForm(formData: FormData, fallback = "/"): string {
  return safeAuthNext(formData.get("next"), fallback);
}

export type AuthState = {
  error?: string;
  ok?: boolean;
  message?: string;
  resetUrl?: string;
  needs2fa?: boolean;
  /** Server-minted challenge id (TOTP or Telegram). Never trust a client user id for 2FA. */
  pendingChallengeId?: string;
  twoFactorMethod?: "totp" | "telegram";
  /** Set when IP/account rate limit blocks login (form-level stand-in for HTTP 429). */
  rateLimited?: boolean;
};

const RATE_LIMITED: AuthState = {
  error: "Слишком много попыток входа. Подожди немного.",
  rateLimited: true,
};

async function loginClientIp(): Promise<string> {
  try {
    return clientIpFromHeaderList(await headers());
  } catch {
    return "unknown";
  }
}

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
  redirect(authNextFromForm(formData));
}

export async function loginAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const login = String(formData.get("login") || "").trim();
  const password = String(formData.get("password") || "");
  const totpCode = String(formData.get("totpCode") || "").trim();
  const pendingChallengeId = String(formData.get("pendingChallengeId") || "").trim();
  const twoFactorMethod = String(formData.get("twoFactorMethod") || "").trim();
  // Legacy client field — must never grant a session without a server challenge.
  const legacyPendingUserId = String(formData.get("pendingUserId") || "").trim();
  const next = authNextFromForm(formData);

  const ip = await loginClientIp();
  const ipKey = `login:ip:${ip}`;

  // Second step: Telegram or TOTP challenge (password already verified server-side).
  if (pendingChallengeId && totpCode) {
    if (!(await allowRateLimit(ipKey, LOGIN_IP_RATE))) return RATE_LIMITED;

    if (twoFactorMethod === "telegram") {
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
      redirect(next);
    }

    if (twoFactorMethod === "totp") {
      const userId = consumeLoginTotpChallenge(pendingChallengeId, totpCode);
      if (!userId) {
        return {
          error: "Неверный код 2FA",
          needs2fa: true,
          pendingChallengeId,
          twoFactorMethod: "totp",
        };
      }
      await createSession(userId);
      redirect(next);
    }

    return { error: "Сессия 2FA истекла — войди снова" };
  }

  if (legacyPendingUserId && totpCode) {
    return { error: "Сессия 2FA истекла — войди снова" };
  }

  if (!login || !password) {
    return { error: "Заполни логин и пароль" };
  }

  if (!(await allowRateLimit(ipKey, LOGIN_IP_RATE))) return RATE_LIMITED;

  const normalized = login.toLowerCase();
  const accountKey = `login:acct:${normalized}`;
  if (await isRateLimited(accountKey, LOGIN_ACCOUNT_FAIL_RATE)) {
    return {
      error: "Слишком много попыток для этого аккаунта. Подожди немного.",
      rateLimited: true,
    };
  }

  const db = getDb();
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
    await allowRateLimit(accountKey, LOGIN_ACCOUNT_FAIL_RATE);
    return { error: "Неверный логин или пароль" };
  }

  if (user.banned) {
    return { error: "Аккаунт заблокирован. Обратитесь к администрации." };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    await allowRateLimit(accountKey, LOGIN_ACCOUNT_FAIL_RATE);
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
    const challenge = createLoginTotpChallenge(user.id);
    return {
      needs2fa: true,
      pendingChallengeId: challenge.id,
      twoFactorMethod: "totp",
      message: "Введи код из приложения-аутентификатора",
    };
  }

  await createSession(user.id);
  redirect(next);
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
  redirect(authNextFromForm(formData));
}
