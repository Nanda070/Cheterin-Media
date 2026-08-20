import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { externalNotificationDeliveries } from "@/lib/db/schema";

export type ExternalChannel = "telegram" | "discord";

export async function sendTelegramMessage(userId: string, text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return false;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: userId, text, disable_web_page_preview: false }),
  });
  return response.ok;
}

async function discordSend(userId: string, text: string): Promise<boolean> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return false;
  const headers = {
    Authorization: `Bot ${token}`,
    "Content-Type": "application/json",
  };
  const dm = await fetch("https://discord.com/api/v10/users/@me/channels", {
    method: "POST",
    headers,
    body: JSON.stringify({ recipient_id: userId }),
  });
  if (!dm.ok) return false;
  const channel = (await dm.json()) as { id?: string };
  if (!channel.id) return false;
  const message = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
    method: "POST",
    headers,
    body: JSON.stringify({ content: text }),
  });
  return message.ok;
}

/**
 * Send once per user/channel/event. Failed delivery is intentionally not marked:
 * a user who later starts/unblocks the bot can receive the next cron attempt.
 */
export async function sendExternalEpisodeNotification(input: {
  channel: ExternalChannel;
  userId: string;
  recipientId: string | null;
  dedupeKey: string;
  text: string;
}): Promise<boolean> {
  const { channel, userId, recipientId, dedupeKey, text } = input;
  if (!recipientId) return false;
  const db = getDb();
  const delivered = db
    .select({ id: externalNotificationDeliveries.id })
    .from(externalNotificationDeliveries)
    .where(
      and(
        eq(externalNotificationDeliveries.userId, userId),
        eq(externalNotificationDeliveries.channel, channel),
        eq(externalNotificationDeliveries.dedupeKey, dedupeKey),
      ),
    )
    .get();
  if (delivered) return false;

  try {
    const sent =
      channel === "telegram"
        ? await sendTelegramMessage(recipientId, text)
        : await discordSend(recipientId, text);
    if (!sent) return false;
    db.insert(externalNotificationDeliveries)
      .values({
        id: crypto.randomUUID(),
        userId,
        channel,
        dedupeKey,
        deliveredAt: new Date(),
      })
      .run();
    return true;
  } catch {
    return false;
  }
}
