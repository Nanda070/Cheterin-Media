import { absoluteUrl } from "@/lib/site-url";
import { formatThreadFooter } from "@/lib/threads/format";

const EMBED_COLOR = 0xff3b5c;

export type ThreadWebhookPayload = {
  publicId: string;
  title: string;
  description: string;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  authorUsername: string;
  publishedAt: Date;
};

/** Channel webhook for Чредс embeds (env override optional). */
const THREADS_WEBHOOK_URL =
  "https://discord.com/api/webhooks/1534323513538641971/4oTphu_STHrKizk5ggbG4GQmzshKf6JwSXa2btuNTMm52A6EI2YGs5Lx1pl3oNEvTmCA";

function getWebhookUrl(): string {
  return process.env.DISCORD_THREADS_WEBHOOK_URL?.trim() || THREADS_WEBHOOK_URL;
}

/** Post Discord embed for a wall thread. Returns message id when available. */
export async function sendThreadDiscordWebhook(
  post: ThreadWebhookPayload,
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const webhookUrl = getWebhookUrl();

  const wallUrl = absoluteUrl(`/threads/${post.publicId}`);
  const title = post.title.trim();
  const body = post.description.trim();

  const embed: Record<string, unknown> = {
    title: "Открыть на стене",
    url: wallUrl,
    color: EMBED_COLOR,
    footer: {
      text: formatThreadFooter(post.authorUsername, post.publishedAt).slice(0, 2048),
    },
  };

  // Field `name` renders as a bold heading (clearer than description text).
  // No blank description lines → less gap above the large image.
  if (title) {
    const value =
      body.length === 0
        ? "\u200b"
        : body.length <= 1024
          ? body
          : `${body.slice(0, 1020)}…`;
    embed.fields = [{ name: title.slice(0, 256), value, inline: false }];
  } else if (body) {
    embed.description = body.slice(0, 4096);
  }

  const image = post.imageUrl?.trim();
  if (image) embed.image = { url: absoluteUrl(image) };

  const thumb = post.thumbnailUrl?.trim();
  if (thumb) embed.thumbnail = { url: absoluteUrl(thumb) };

  try {
    const res = await fetch(`${webhookUrl}?wait=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ embeds: [embed] }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        error: `Discord webhook ${res.status}: ${text.slice(0, 200)}`,
      };
    }

    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, messageId: json?.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "webhook failed";
    return { ok: false, error: message };
  }
}
