import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  externalNotificationDeliveries,
  notifyDeliveryLog,
  users,
} from "@/lib/db/schema";
import { telegramEpisodeKeyboard } from "@/lib/notify/telegram-keyboard";

export type ExternalChannel = "telegram" | "discord";

export type ExternalEpisodeStatus =
  | "delivered"
  | "already_delivered"
  | "permanent_skip"
  | "transient_fail"
  | "no_recipient";

/**
 * Outcome of one external episode DM attempt.
 * - delivered: newly sent this call
 * - pending: transient failure — next cron must retry (do not advance cursor)
 * Permanent skips / already-delivered / no recipient are terminal (pending: false).
 */
export type ExternalEpisodeSendResult = {
  delivered: boolean;
  pending: boolean;
  status: ExternalEpisodeStatus;
};

/** Pure invariant: hold episode cursor while any required external send is still pending. */
export function shouldAdvanceEpisodeCursor(externalPending: boolean): boolean {
  return !externalPending;
}

/** True when this send result must hold the episode cursor for a later cron. */
export function isExternalFanoutPending(result: ExternalEpisodeSendResult): boolean {
  return result.pending || result.status === "transient_fail";
}

/** Pure helper for checks: fanout batch allows cursor advance iff no transient fails. */
export function canAdvanceCursorAfterFanout(
  results: Array<ExternalEpisodeSendResult | ExternalEpisodeStatus>,
): boolean {
  return !results.some((r) => {
    if (typeof r === "string") return r === "transient_fail";
    return isExternalFanoutPending(r);
  });
}

function result(status: ExternalEpisodeStatus): ExternalEpisodeSendResult {
  return {
    status,
    delivered: status === "delivered",
    pending: status === "transient_fail",
  };
}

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

function markUserDeliveryStatus(
  userId: string,
  channel: ExternalChannel,
  status: string,
) {
  try {
    getDb()
      .update(users)
      .set(
        channel === "telegram"
          ? { lastTelegramDelivery: status, updatedAt: new Date() }
          : { lastDiscordDelivery: status, updatedAt: new Date() },
      )
      .where(eq(users.id, userId))
      .run();
  } catch {
    /* never throw */
  }
}

function recordDeliveryRow(input: {
  userId: string;
  channel: ExternalChannel;
  dedupeKey: string;
}) {
  try {
    getDb()
      .insert(externalNotificationDeliveries)
      .values({
        id: crypto.randomUUID(),
        userId: input.userId,
        channel: input.channel,
        dedupeKey: input.dedupeKey,
        deliveredAt: new Date(),
      })
      .run();
  } catch {
    /* unique race — treat as already recorded */
  }
}

/**
 * Classify provider/API errors for episode fanout.
 * Permanent → record skip + allow cursor advance; transient → retry next cron.
 */
export function classifyExternalDeliveryError(
  channel: ExternalChannel,
  error: string | null | undefined,
): "permanent" | "transient" {
  const raw = (error || "").toLowerCase();
  if (!raw) return "transient";

  // Ops misconfig: keep retrying so a later token fix still delivers.
  if (raw.includes("no_token")) return "transient";
  if (raw === "network" || raw.includes("fetch failed") || raw.includes("econn")) {
    return "transient";
  }

  // Rate limits / upstream overload — never permanent-skip these.
  if (raw.includes("429") || raw.includes("rate")) return "transient";
  if (/\b5\d\d\b/.test(raw) || raw.includes("http_5")) return "transient";

  // Telegram / Discord: user blocked bot, never /start, chat gone, DMs closed.
  if (
    raw.includes("blocked") ||
    raw.includes("deactivated") ||
    raw.includes("chat not found") ||
    raw.includes("user not found") ||
    raw.includes("bot was kicked") ||
    raw.includes("forbidden") ||
    raw.includes("cannot initiate") ||
    raw.includes("have no access") ||
    raw.includes("privacy")
  ) {
    return "permanent";
  }

  if (channel === "telegram") {
    if (raw.includes("http_403") || raw.includes("_403")) return "permanent";
    if (raw.includes("http_400") && raw.includes("chat")) return "permanent";
  }

  if (channel === "discord") {
    // dm_403 / msg_403 — user closed DMs or blocked the bot.
    if (raw.includes("403")) return "permanent";
    if (raw.includes("404")) return "permanent";
  }

  return "transient";
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `http_${response.status}`;
    try {
      const json = JSON.parse(text) as {
        description?: string;
        message?: string;
        error?: string;
      };
      const detail =
        json.description || json.message || json.error || text.slice(0, 180);
      return `http_${response.status}:${detail}`;
    } catch {
      return `http_${response.status}:${text.slice(0, 180)}`;
    }
  } catch {
    return `http_${response.status}`;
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
      return { ok: false, error: await readErrorBody(response) };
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
    if (!dm.ok) {
      const body = await readErrorBody(dm);
      return { ok: false, error: `dm_${body}` };
    }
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
    if (!message.ok) {
      const body = await readErrorBody(message);
      return { ok: false, error: `msg_${body}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "network" };
  }
}

/**
 * Send once per user/channel/event.
 * Transient failures are not recorded in deliveries → next cron retries.
 * Permanent failures (blocked / no /start / DMs closed) are recorded as a skip
 * so the episode cursor can advance without forever-retrying a dead recipient.
 */
export async function sendExternalEpisodeNotification(input: {
  channel: ExternalChannel;
  userId: string;
  recipientId: string | null;
  dedupeKey: string;
  text: string;
  href?: string;
}): Promise<ExternalEpisodeSendResult> {
  const { channel, userId, recipientId, dedupeKey, text, href } = input;
  if (!recipientId) return result("no_recipient");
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
  if (delivered) return result("already_delivered");

  try {
    const sent =
      channel === "telegram"
        ? await sendTelegramMessage(
            recipientId,
            text,
            href
              ? {
                  reply_markup: telegramEpisodeKeyboard(
                    href.startsWith("http") ? href : `https://chetmedia.com${href}`,
                  ),
                }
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
    markUserDeliveryStatus(userId, channel, status);
    if (sent.ok) {
      recordDeliveryRow({ userId, channel, dedupeKey });
      return result("delivered");
    }
    if (classifyExternalDeliveryError(channel, sent.error) === "permanent") {
      // Terminal for this user/channel/episode — do not retry forever.
      recordDeliveryRow({ userId, channel, dedupeKey });
      markUserDeliveryStatus(userId, channel, `skip:${sent.error || "permanent"}`);
      return result("permanent_skip");
    }
    return result("transient_fail");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "throw";
    logDelivery({
      userId,
      channel,
      dedupeKey,
      ok: false,
      error: msg,
    });
    if (classifyExternalDeliveryError(channel, msg) === "permanent") {
      recordDeliveryRow({ userId, channel, dedupeKey });
      return result("permanent_skip");
    }
    return result("transient_fail");
  }
}
