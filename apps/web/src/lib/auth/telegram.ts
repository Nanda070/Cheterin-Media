import crypto from "node:crypto";

export type TelegramLoginData = {
  id: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
};

const MAX_AUTH_AGE_SECONDS = 24 * 60 * 60;

export function telegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_BOT_USERNAME?.trim());
}

/** Verify the Telegram Login Widget HMAC; never accept the browser payload unchecked. */
export function verifyTelegramLogin(data: Record<string, string>): TelegramLoginData | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const hash = data.hash;
  const authDate = Number(data.auth_date);
  const id = String(data.id || "").trim();
  if (!token || !hash || !id || !Number.isFinite(authDate)) return null;
  if (Math.abs(Math.floor(Date.now() / 1000) - authDate) > MAX_AUTH_AGE_SECONDS) return null;

  const checkString = Object.entries(data)
    .filter(([key, value]) => key !== "hash" && value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHash("sha256").update(token).digest();
  const expected = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const receivedBuffer = Buffer.from(hash, "hex");
  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
    return null;
  }

  return {
    id,
    first_name: data.first_name?.slice(0, 128),
    last_name: data.last_name?.slice(0, 128),
    username: data.username?.slice(0, 64),
    photo_url: data.photo_url?.slice(0, 2048),
    auth_date: String(authDate),
    hash,
  };
}
