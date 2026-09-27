import { lt } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  emailChangeTokens,
  emailOtp,
  loginTotpChallenges,
  passwordResetTokens,
  sessions,
  telegramLinkCodes,
  telegramTwoFactorCodes,
  webauthnChallenges,
} from "@/lib/db/schema";

/** Retention for finished/failed background_jobs rows (pruned by cleanup_expired). */
export const FINISHED_JOBS_RETENTION_MS = 14 * 86400_000;

export type CleanupExpiredResult = {
  sessions: number;
  passwordResetTokens: number;
  emailChangeTokens: number;
  emailOtp: number;
  loginTotpChallenges: number;
  telegramTwoFactorCodes: number;
  telegramLinkCodes: number;
  webauthnChallenges: number;
};

/**
 * Global purge of expired auth/session rows.
 * OTP also cleans on read per-email; this job is the process-wide policy.
 */
export function cleanupExpiredAuthRows(now = new Date()): CleanupExpiredResult {
  const db = getDb();

  const del = <T extends { changes: number }>(run: () => T): number => {
    try {
      return run().changes;
    } catch {
      return 0;
    }
  };

  return {
    sessions: del(() => db.delete(sessions).where(lt(sessions.expiresAt, now)).run()),
    passwordResetTokens: del(() =>
      db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, now)).run(),
    ),
    emailChangeTokens: del(() =>
      db.delete(emailChangeTokens).where(lt(emailChangeTokens.expiresAt, now)).run(),
    ),
    emailOtp: del(() => db.delete(emailOtp).where(lt(emailOtp.expiresAt, now)).run()),
    loginTotpChallenges: del(() =>
      db.delete(loginTotpChallenges).where(lt(loginTotpChallenges.expiresAt, now)).run(),
    ),
    telegramTwoFactorCodes: del(() =>
      db
        .delete(telegramTwoFactorCodes)
        .where(lt(telegramTwoFactorCodes.expiresAt, now))
        .run(),
    ),
    telegramLinkCodes: del(() =>
      db.delete(telegramLinkCodes).where(lt(telegramLinkCodes.expiresAt, now)).run(),
    ),
    webauthnChallenges: del(() =>
      db.delete(webauthnChallenges).where(lt(webauthnChallenges.expiresAt, now)).run(),
    ),
  };
}
