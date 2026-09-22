import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { consumeBackupCode, verifyTotpCode } from "@/lib/auth/totp";
import { getDb } from "@/lib/db";
import { loginTotpChallenges, users } from "@/lib/db/schema";

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

/** After password OK: mint a short-lived challenge instead of trusting client userId. */
export function createLoginTotpChallenge(userId: string): { id: string } {
  const db = getDb();
  const now = new Date();
  const id = crypto.randomUUID();
  db.delete(loginTotpChallenges).where(eq(loginTotpChallenges.userId, userId)).run();
  db.insert(loginTotpChallenges)
    .values({
      id,
      userId,
      expiresAt: new Date(now.getTime() + CHALLENGE_TTL_MS),
      attempts: 0,
      createdAt: now,
    })
    .run();
  return { id };
}

/**
 * Verify TOTP / backup code against a server-side challenge.
 * Returns userId on success; null if unknown, expired, locked, or wrong code.
 */
export function consumeLoginTotpChallenge(challengeId: string, code: string): string | null {
  const db = getDb();
  const row = db
    .select()
    .from(loginTotpChallenges)
    .where(
      and(eq(loginTotpChallenges.id, challengeId), gt(loginTotpChallenges.expiresAt, new Date())),
    )
    .get();
  if (!row || row.attempts >= MAX_ATTEMPTS) return null;

  const user = db.select().from(users).where(eq(users.id, row.userId)).get();
  if (!user || user.banned || !user.totpEnabled || !user.totpSecret) {
    db.delete(loginTotpChallenges).where(eq(loginTotpChallenges.id, row.id)).run();
    return null;
  }

  if (verifyTotpCode(user.totpSecret, code)) {
    db.delete(loginTotpChallenges).where(eq(loginTotpChallenges.id, row.id)).run();
    return user.id;
  }

  const nextBackup = consumeBackupCode(user.totpBackupCodes, code);
  if (nextBackup !== null) {
    db.update(users)
      .set({ totpBackupCodes: nextBackup, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .run();
    db.delete(loginTotpChallenges).where(eq(loginTotpChallenges.id, row.id)).run();
    return user.id;
  }

  db.update(loginTotpChallenges)
    .set({ attempts: row.attempts + 1 })
    .where(eq(loginTotpChallenges.id, row.id))
    .run();
  return null;
}
