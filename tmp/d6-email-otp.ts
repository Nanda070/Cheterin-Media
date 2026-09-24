import { createHash, randomInt } from "node:crypto";
import { and, desc, eq, gt, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { emailOtp, users } from "@/lib/db/schema";
import { sendMail } from "@/lib/mail/smtp";
import {
  OTP_SEND_SMTP_QUEUE_RATE,
  consumeRateLimit,
  rateLimitKey,
} from "@/lib/http/rate-limit";

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_PER_HOUR = 5;

export type OtpSendResult =
  | { ok: true; cooldownSec: number }
  | { ok: false; error: string; cooldownSec?: number };

export type OtpConsumeResult =
  | { ok: true }
  | { ok: false; error: string };

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function hashOtpCode(email: string, code: string) {
  return createHash("sha256").update(`${email}:${code}`).digest("hex");
}

function generateOtpCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function buildRegistrationEmail(code: string) {
  const subject = "╨Ü╨╛╨┤ ╨┤╨╗╤Å ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╨╕ ╨╜╨░ ChetMedia";
  const text = [
    "╨Ü╨╛╨┤ ╨┤╨╗╤Å ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╨╕ ╨╜╨░ ChetMedia",
    "",
    `╨Æ╨░╤ê ╨║╨╛╨┤: ${code}`,
    "",
    "╨Ü╨╛╨┤ ╨┤╨╡╨╣╤ü╤é╨▓╤â╨╡╤é 10 ╨╝╨╕╨╜╤â╤é. ╨ò╤ü╨╗╨╕ ╨▓╤ï ╨╜╨╡ ╨╖╨░╨┐╤Ç╨░╤ê╨╕╨▓╨░╨╗╨╕ ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╤Ä ΓÇö ╨┐╤Ç╨╛╤ü╤é╨╛ ╨┐╤Ç╨╛╨╕╨│╨╜╨╛╤Ç╨╕╤Ç╤â╨╣╤é╨╡ ╤ì╤é╨╛ ╨┐╨╕╤ü╤î╨╝╨╛.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#090909;color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#090909;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#121212;border:1px solid #ffffff14;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:28px 28px 8px;text-align:center;">
              <div style="font-size:13px;letter-spacing:0.22em;text-transform:uppercase;color:#ff3b5c;font-weight:700;">ChetMedia</div>
              <h1 style="margin:18px 0 0;font-size:22px;line-height:1.35;font-weight:800;color:#ffffff;">╨Ü╨╛╨┤ ╨┤╨╗╤Å ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╨╕ ╨╜╨░ ChetMedia</h1>
              <p style="margin:12px 0 0;font-size:14px;line-height:1.55;color:#a3a3a3;">╨Æ╨▓╨╡╨┤╨╕╤é╨╡ ╤ì╤é╨╛╤é ╨║╨╛╨┤ ╨╜╨░ ╤ü╤é╤Ç╨░╨╜╨╕╤å╨╡ ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╨╕, ╤ç╤é╨╛╨▒╤ï ╨┐╨╛╨┤╤é╨▓╨╡╤Ç╨┤╨╕╤é╤î email.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <div style="background:#090909;border:1px solid #ff3b5c33;border-radius:16px;padding:22px 16px;text-align:center;">
                <div style="font-size:36px;letter-spacing:0.35em;font-weight:800;color:#ffffff;font-variant-numeric:tabular-nums;">${code}</div>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 28px;text-align:center;">
              <p style="margin:0;font-size:13px;line-height:1.5;color:#737373;">╨Ü╨╛╨┤ ╨┤╨╡╨╣╤ü╤é╨▓╤â╨╡╤é <span style="color:#ff3b5c;">10 ╨╝╨╕╨╜╤â╤é</span>. ╨¥╨╕╨║╨╛╨╝╤â ╨╡╨│╨╛ ╨╜╨╡ ╤ü╨╛╨╛╨▒╤ë╨░╨╣╤é╨╡.</p>
              <p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#525252;">╨ò╤ü╨╗╨╕ ╨▓╤ï ╨╜╨╡ ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨╕╤Ç╨╛╨▓╨░╨╗╨╕╤ü╤î ╨╜╨░ ChetMedia, ╨┐╤Ç╨╛╤ü╤é╨╛ ╨┐╤Ç╨╛╨╕╨│╨╜╨╛╤Ç╨╕╤Ç╤â╨╣╤é╨╡ ╨┐╨╕╤ü╤î╨╝╨╛.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

/**
 * Sent instead of a registration code when the email already has an
 * account ΓÇö keeps `sendRegistrationOtp`'s response (and SMTP-queue
 * consumption / failure mode) identical for existing vs missing emails,
 * so the API never leaks whether an address is registered. (AUDIT-PLAN D6)
 */
function buildAlreadyRegisteredEmail() {
  const subject = "╨ƒ╨╛╨┐╤ï╤é╨║╨░ ╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨░╤å╨╕╨╕ ╨╜╨░ ChetMedia";
  const text = [
    "╨Ü╤é╨╛-╤é╨╛ (╨▓╨╛╨╖╨╝╨╛╨╢╨╜╨╛ ╨▓╤ï) ╨┐╨╛╨┐╤ï╤é╨░╨╗╤ü╤Å ╨╖╨░╤Ç╨╡╨│╨╕╤ü╤é╤Ç╨╕╤Ç╨╛╨▓╨░╤é╤î╤ü╤Å ╨╜╨░ ChetMedia ╤ü ╤ì╤é╨╕╨╝ email.",
    "",
    "╨É╨║╨║╨░╤â╨╜╤é ╤ü ╤ì╤é╨╕╨╝ ╨░╨┤╤Ç╨╡╤ü╨╛╨╝ ╤â╨╢╨╡ ╤ü╤â╤ë╨╡╤ü╤é╨▓╤â╨╡╤é ΓÇö ╨┐╤Ç╨╛╤ü╤é╨╛ ╨▓╨╛╨╣╨┤╨╕ ╨▓ ╨╜╨╡╨│╨╛ ╨╜╨░ chetmedia.com.",
    "",
    "╨ò╤ü╨╗╨╕ ╤ì╤é╨╛ ╨╜╨╡ ╨▓╤ï ΓÇö ╨╜╨╕╤ç╨╡╨│╨╛ ╨┤╨╡╨╗╨░╤é╤î ╨╜╨╡ ╨╜╤â╨╢╨╜╨╛, ╨┐╤Ç╨╛╤ü╤é╨╛ ╨┐╤Ç╨╛╨╕╨│╨╜╨╛╤Ç╨╕╤Ç╤â╨╣ ╨┐╨╕╤ü╤î╨╝╨╛.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#090909;color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#090909;padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#121212;border:1px solid #ffffff14;border-radius:20px;overflow:hidden;">
          <tr>
            <td style="padding:28px 28px 8px;text-align:center;">
              <div style="font-size:13px;letter-spacing:0.22em;text-transform:uppercase;color:#ff3b5c;font-weight:700;">ChetMedia</div>
              <h1 style="margin:18px 0 0;font-size:22px;line-height:1.35;font-weight:800;color:#ffffff;">╨É╨║╨║╨░╤â╨╜╤é ╤â╨╢╨╡ ╤ü╤â╤ë╨╡╤ü╤é╨▓╤â╨╡╤é</h1>
              <p style="margin:12px 0 0;font-size:14px;line-height:1.55;color:#a3a3a3;">╨í ╤ì╤é╨╕╨╝ email ╤â╨╢╨╡ ╨╡╤ü╤é╤î ╨░╨║╨║╨░╤â╨╜╤é ╨╜╨░ ChetMedia ΓÇö ╨┐╤Ç╨╛╤ü╤é╨╛ ╨▓╨╛╨╣╨┤╨╕ ╨▓ ╨╜╨╡╨│╨╛.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 28px;text-align:center;">
              <p style="margin:0;font-size:13px;line-height:1.5;color:#737373;">╨ò╤ü╨╗╨╕ ╤ì╤é╨╛ ╨╜╨╡ ╨▓╤ï ΓÇö ╨┐╤Ç╨╛╤ü╤é╨╛ ╨┐╤Ç╨╛╨╕╨│╨╜╨╛╤Ç╨╕╤Ç╤â╨╣ ╨┐╨╕╤ü╤î╨╝╨╛.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

export async function sendRegistrationOtp(
  rawEmail: string,
  deps: { sendMail?: typeof sendMail } = {},
): Promise<OtpSendResult> {
  const send = deps.sendMail ?? sendMail;
  const email = normalizeEmail(rawEmail);
  if (!email || !email.includes("@") || email.length > 254) {
    return { ok: false, error: "╨ú╨║╨░╨╢╨╕ ╨║╨╛╤Ç╤Ç╨╡╨║╤é╨╜╤ï╨╣ email" };
  }

  const db = getDb();
  // NOTE: intentionally *not* returned early ΓÇö existing vs missing email must
  // stay indistinguishable from the response (AUDIT-PLAN D6). Both branches
  // run the same rate-limit bookkeeping below; only the email content differs.
  const existingUser = db.select({ id: users.id }).from(users).where(eq(users.email, email)).get();

  const nowMs = Date.now();
  const now = new Date(nowMs);
  const hourAgo = new Date(nowMs - 60 * 60 * 1000);
  const dayAgo = new Date(nowMs - 24 * 60 * 60 * 1000);

  // Prune stale history (keeps last-hour rows for rate limiting).
  db.delete(emailOtp)
    .where(and(eq(emailOtp.email, email), lt(emailOtp.createdAt, dayAgo)))
    .run();

  const recentHour = db
    .select({ count: sql<number>`count(*)` })
    .from(emailOtp)
    .where(and(eq(emailOtp.email, email), gte(emailOtp.createdAt, hourAgo)))
    .get();

  if ((recentHour?.count ?? 0) >= OTP_MAX_PER_HOUR) {
    return {
      ok: false,
      error: "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨╖╨░╨┐╤Ç╨╛╤ü╨╛╨▓. ╨ƒ╨╛╨┐╤Ç╨╛╨▒╤â╨╣ ╤ç╨╡╤Ç╨╡╨╖ ╤ç╨░╤ü.",
    };
  }

  const latest = db
    .select()
    .from(emailOtp)
    .where(eq(emailOtp.email, email))
    .orderBy(desc(emailOtp.createdAt))
    .limit(1)
    .get();

  if (latest) {
    const elapsed = nowMs - latest.createdAt.getTime();
    if (elapsed < OTP_COOLDOWN_MS) {
      const cooldownSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
      return {
        ok: false,
        error: `╨ƒ╨╛╨┤╨╛╨╢╨┤╨╕ ${cooldownSec} ╤ü╨╡╨║. ╨┐╨╡╤Ç╨╡╨┤ ╨┐╨╛╨▓╤é╨╛╤Ç╨╜╨╛╨╣ ╨╛╤é╨┐╤Ç╨░╨▓╨║╨╛╨╣`,
        cooldownSec,
      };
    }
  }

  // Global SMTP-queue guard (independent of IP/email ΓÇö AUDIT-PLAN D6). Checked
  // *before* branching on existingUser so a saturated queue rejects both
  // cases with the same shape, keeping the response indistinguishable.
  const smtpQueue = await consumeRateLimit(
    rateLimitKey("otp-send", "smtp-queue"),
    OTP_SEND_SMTP_QUEUE_RATE,
  );
  if (!smtpQueue.allowed) {
    return {
      ok: false,
      error: "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨╖╨░╨┐╤Ç╨╛╤ü╨╛╨▓. ╨ƒ╨╛╨┐╤Ç╨╛╨▒╤â╨╣ ╤ç╨╡╤Ç╨╡╨╖ ╨╝╨╕╨╜╤â╤é╤â.",
      cooldownSec: smtpQueue.retryAfterSec,
    };
  }

  // Invalidate previous active codes without deleting (preserve hourly counters).
  db.update(emailOtp)
    .set({ expiresAt: new Date(nowMs - 1) })
    .where(and(eq(emailOtp.email, email), gt(emailOtp.expiresAt, now)))
    .run();

  const code = generateOtpCode();
  const codeHash = hashOtpCode(email, code);
  const createdAt = now;
  const expiresAt = new Date(nowMs + OTP_TTL_MS);
  const id = crypto.randomUUID();

  db.insert(emailOtp)
    .values({
      id,
      email,
      codeHash,
      expiresAt,
      attempts: 0,
      createdAt,
    })
    .run();

  try {
    // Existing accounts get a generic "already registered" notice instead of
    // a usable code ΓÇö the SMTP call still happens either way, so success
    // *and* failure modes stay identical for existing vs missing emails.
    const mail = existingUser ? buildAlreadyRegisteredEmail() : buildRegistrationEmail(code);
    await send({ to: email, ...mail });
  } catch (err) {
    db.delete(emailOtp).where(eq(emailOtp.id, id)).run();
    if (process.env.NODE_ENV !== "production") {
      console.error("[otp] failed to send email (SMTP)", err instanceof Error ? err.message : "unknown");
    } else {
      console.error("[otp] failed to send email");
    }
    return { ok: false, error: "╨¥╨╡ ╤â╨┤╨░╨╗╨╛╤ü╤î ╨╛╤é╨┐╤Ç╨░╨▓╨╕╤é╤î ╨║╨╛╨┤. ╨ƒ╨╛╨┐╤Ç╨╛╨▒╤â╨╣ ╨┐╨╛╨╖╨╢╨╡." };
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      existingUser
        ? `[otp] sent already-registered notice to ${email}`
        : `[otp] sent registration code to ${email}`,
    );
  }

  return { ok: true, cooldownSec: Math.ceil(OTP_COOLDOWN_MS / 1000) };
}

function getActiveOtpRow(email: string) {
  const db = getDb();
  const now = new Date();

  db.delete(emailOtp)
    .where(and(eq(emailOtp.email, email), lt(emailOtp.expiresAt, now), lt(emailOtp.createdAt, new Date(Date.now() - 60 * 60 * 1000))))
    .run();

  return db
    .select()
    .from(emailOtp)
    .where(and(eq(emailOtp.email, email), gt(emailOtp.expiresAt, now)))
    .orderBy(desc(emailOtp.createdAt))
    .limit(1)
    .get();
}

function failAttempt(row: typeof emailOtp.$inferSelect): OtpConsumeResult {
  const db = getDb();
  const nextAttempts = row.attempts + 1;
  if (nextAttempts >= OTP_MAX_ATTEMPTS) {
    db.update(emailOtp)
      .set({ attempts: nextAttempts, expiresAt: new Date(Date.now() - 1) })
      .where(eq(emailOtp.id, row.id))
      .run();
    return { ok: false, error: "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨┐╨╛╨┐╤ï╤é╨╛╨║. ╨ù╨░╨┐╤Ç╨╛╤ü╨╕ ╨╜╨╛╨▓╤ï╨╣ ╨║╨╛╨┤." };
  }
  db.update(emailOtp)
    .set({ attempts: nextAttempts })
    .where(eq(emailOtp.id, row.id))
    .run();
  return {
    ok: false,
    error: `╨¥╨╡╨▓╨╡╤Ç╨╜╤ï╨╣ ╨║╨╛╨┤. ╨₧╤ü╤é╨░╨╗╨╛╤ü╤î ╨┐╨╛╨┐╤ï╤é╨╛╨║: ${OTP_MAX_ATTEMPTS - nextAttempts}`,
  };
}

/** Consume a valid unused OTP for registration. Invalidates the row on success. */
export function consumeRegistrationOtp(rawEmail: string, rawCode: string): OtpConsumeResult {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode || "").trim().replace(/\s+/g, "");

  if (!email || !email.includes("@")) {
    return { ok: false, error: "╨ú╨║╨░╨╢╨╕ ╨║╨╛╤Ç╤Ç╨╡╨║╤é╨╜╤ï╨╣ email" };
  }
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "╨Æ╨▓╨╡╨┤╨╕ 6-╨╖╨╜╨░╤ç╨╜╤ï╨╣ ╨║╨╛╨┤ ╨╕╨╖ ╨┐╨╕╤ü╤î╨╝╨░" };
  }

  const row = getActiveOtpRow(email);
  if (!row) {
    return { ok: false, error: "╨Ü╨╛╨┤ ╨╕╤ü╤é╤æ╨║ ╨╕╨╗╨╕ ╨╜╨╡ ╨▒╤ï╨╗ ╨╛╤é╨┐╤Ç╨░╨▓╨╗╨╡╨╜. ╨ù╨░╨┐╤Ç╨╛╤ü╨╕ ╨╜╨╛╨▓╤ï╨╣." };
  }

  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨┐╨╛╨┐╤ï╤é╨╛╨║. ╨ù╨░╨┐╤Ç╨╛╤ü╨╕ ╨╜╨╛╨▓╤ï╨╣ ╨║╨╛╨┤." };
  }

  if (hashOtpCode(email, code) !== row.codeHash) {
    return failAttempt(row);
  }

  // Mark used (invalidate) ΓÇö keep row for rate-limit history.
  getDb()
    .update(emailOtp)
    .set({ expiresAt: new Date(Date.now() - 1), attempts: OTP_MAX_ATTEMPTS })
    .where(eq(emailOtp.id, row.id))
    .run();

  return { ok: true };
}

/** Validate OTP without consuming it (registerAction consumes). */
export function checkRegistrationOtp(rawEmail: string, rawCode: string): OtpConsumeResult {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode || "").trim().replace(/\s+/g, "");

  if (!email || !email.includes("@")) {
    return { ok: false, error: "╨ú╨║╨░╨╢╨╕ ╨║╨╛╤Ç╤Ç╨╡╨║╤é╨╜╤ï╨╣ email" };
  }
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "╨Æ╨▓╨╡╨┤╨╕ 6-╨╖╨╜╨░╤ç╨╜╤ï╨╣ ╨║╨╛╨┤ ╨╕╨╖ ╨┐╨╕╤ü╤î╨╝╨░" };
  }

  const row = getActiveOtpRow(email);
  if (!row) {
    return { ok: false, error: "╨Ü╨╛╨┤ ╨╕╤ü╤é╤æ╨║ ╨╕╨╗╨╕ ╨╜╨╡ ╨▒╤ï╨╗ ╨╛╤é╨┐╤Ç╨░╨▓╨╗╨╡╨╜. ╨ù╨░╨┐╤Ç╨╛╤ü╨╕ ╨╜╨╛╨▓╤ï╨╣." };
  }

  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, error: "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨┐╨╛╨┐╤ï╤é╨╛╨║. ╨ù╨░╨┐╤Ç╨╛╤ü╨╕ ╨╜╨╛╨▓╤ï╨╣ ╨║╨╛╨┤." };
  }

  // Preview only ΓÇö do not burn attempts (consumeRegistrationOtp does that on register).
  if (hashOtpCode(email, code) !== row.codeHash) {
    return { ok: false, error: "╨¥╨╡╨▓╨╡╤Ç╨╜╤ï╨╣ ╨║╨╛╨┤" };
  }

  return { ok: true };
}
