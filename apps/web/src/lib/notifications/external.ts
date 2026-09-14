import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  externalNotificationDeliveries,
  notifyDeliveryLog,
  users,
} from "@/lib/db/schema";
import { telegramEpisodeKeyboard } from "@/lib/notify/telegram-keyboard";

export type ExternalChannel = "telegram" | "discord";

function logDelivery(opts: {
  userId: string | null;
  channel: string;
  dedupeKey?: string | null;
  ok: boolean;
  error?: string | null;
}) {
  try {
    getDb()
      .insert(notifyDeliveryLog)
      .values({
        id: crypto.randomUUID(),
        userId: opts.userId,
        channel: opts.channel,
        dedupeKey: opts.dedupeKey || null,
        ok: opts.ok,
        error: opts.error || null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    /* never throw */
  }
}

export async function sendTelegramMessage(
  userId: string,
  text: string,
  extra?: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false, error: "no_token" };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: userId,
        text,
        disable_web_page_preview: false,
        ...extra,
      }),
    });
    if (!response.ok) {
      const err = `http_${response.status}`;
      return { ok: false, error: err };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "network" };
  }
}

async function discordSend(userId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return { ok: false, error: "no_token" };
  const headers = {
    Authorization: `Bot ${token}`,
    "Content-Type": "application/json; charset=utf-8",
  };
  try {
    const dm = await fetch("https://discord.com/api/v10/users/@me/channels", {
      method: "POST",
      headers,
      body: JSON.stringify({ recipient_id: userId }),
    });
    if (!dm.ok) return { ok: false, error: `dm_${dm.status}` };
    const channel = (await dm.json()) as { id?: string };
    if (!channel.id) return { ok: false, error: "no_channel" };
    const message = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        content: text,
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 5,
                label: "Открыть на ChetMedia",
                url: text.match(/https?:\/\/\S+/)?.[0] || "https://chetmedia.com",
              },
            ],
          },
        ],
      }),
    });
    if (!message.ok) return { ok: false, error: `msg_${message.status}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "network" };
  }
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
  href?: string;
}): Promise<boolean> {
  const { channel, userId, recipientId, dedupeKey, text, href } = input;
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
        ? await sendTelegramMessage(
            recipientId,
            text,
            href
              ? { reply_markup: telegramEpisodeKeyboard(href.startsWith("http") ? href : `https://chetmedia.com${href}`) }
              : undefined,
          )
        : await discordSend(recipientId, text);
    logDelivery({
      userId,
      channel,
      dedupeKey,
      ok: sent.ok,
      error: sent.error || null,
    });
    const status = sent.ok ? "ok" : sent.error || "fail";
    db.update(users)
      .set(
        channel === "telegram"
          ? { lastTelegramDelivery: status, updatedAt: new Date() }
          : { lastDiscordDelivery: status, updatedAt: new Date() },
      )
      .where(eq(users.id, userId))
      .run();
    if (!sent.ok) return false;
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
  } catch (err) {
    logDelivery({
      userId,
      channel,
      dedupeKey,
      ok: false,
      error: err instanceof Error ? err.message : "throw",
    });
    return false;
  }
}
