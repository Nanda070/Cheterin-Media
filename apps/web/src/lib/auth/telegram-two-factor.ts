import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { telegramTwoFactorCodes } from "@/lib/db/schema";
import { sendTelegramMessage } from "@/lib/notifications/external";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;

function hashCode(code: string) {
  return crypto.createHash("sha256").update(code).digest("hex");
}

function newCode() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export async function createTelegramTwoFactorChallenge(input: {
  userId: string;
  telegramId: string;
}): Promise<{ id: string; error?: string }> {
  const db = getDb();
  const now = new Date();
  const recent = db
    .select()
    .from(telegramTwoFactorCodes)
    .where(
      and(
        eq(telegramTwoFactorCodes.userId, input.userId),
        gt(telegramTwoFactorCodes.createdAt, new Date(now.getTime() - RESEND_COOLDOWN_MS)),
      ),
    )
    .get();
  if (recent) return { id: "", error: "Код уже отправлен. Подожди минуту." };

  const code = newCode();
  const id = crypto.randomUUID();
  const sent = await sendTelegramMessage(
    input.telegramId,
    `Код входа ChetMedia: ${code}\nОн действует 10 минут. Никому не сообщайте этот код.`,
  );
  if (!sent) {
    return {
      id: "",
      error: "Не удалось отправить код в Telegram. Открой бота, нажми Start и попробуй снова.",
    };
  }
  db.delete(telegramTwoFactorCodes).where(eq(telegramTwoFactorCodes.userId, input.userId)).run();
  db.insert(telegramTwoFactorCodes)
    .values({
      id,
      userId: input.userId,
      codeHash: hashCode(code),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      attempts: 0,
      createdAt: now,
    })
    .run();
  return { id };
}

export function consumeTelegramTwoFactorChallenge(challengeId: string, code: string): string | null {
  const db = getDb();
  const row = db
    .select()
    .from(telegramTwoFactorCodes)
    .where(and(eq(telegramTwoFactorCodes.id, challengeId), gt(telegramTwoFactorCodes.expiresAt, new Date())))
    .get();
  if (!row || row.attempts >= MAX_ATTEMPTS) return null;
  const received = Buffer.from(hashCode(code), "hex");
  const expected = Buffer.from(row.codeHash, "hex");
  const valid =
    received.length === expected.length && crypto.timingSafeEqual(received, expected);
  if (!valid) {
    db.update(telegramTwoFactorCodes)
      .set({ attempts: row.attempts + 1 })
      .where(eq(telegramTwoFactorCodes.id, row.id))
      .run();
    return null;
  }
  db.delete(telegramTwoFactorCodes).where(eq(telegramTwoFactorCodes.id, row.id)).run();
  return row.userId;
}
