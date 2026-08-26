import { absolutePublicUrl, absoluteUrl, hasPublicSiteOrigin } from "@/lib/site-url";
import { formatThreadUsername } from "@/lib/threads/format";

const ACCENT_COLOR = 0xff3b5c;
/** MessageFlags.IS_COMPONENTS_V2 — disables legacy content/embeds. */
const IS_COMPONENTS_V2 = 1 << 15;

const TYPE = {
  actionRow: 1,
  button: 2,
  text: 10,
  mediaGallery: 12,
  separator: 14,
  container: 17,
} as const;

const BUTTON_LINK = 5;
const TEXT_DISPLAY_LIMIT = 4000;

export type ThreadWebhookPayload = {
  publicId: string;
  title: string;
  description: string;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  authorUsername: string;
  publishedAt: Date;
};

type DiscordComponent = Record<string, unknown>;

/** Channel webhook for Чредс (env override optional). */
const THREADS_WEBHOOK_URL =
  "https://discord.com/api/webhooks/1534323513538641971/4oTphu_STHrKizk5ggbG4GQmzshKf6JwSXa2btuNTMm52A6EI2YGs5Lx1pl3oNEvTmCA";

function getWebhookUrl(): string {
  return process.env.DISCORD_THREADS_WEBHOOK_URL?.trim() || THREADS_WEBHOOK_URL;
}

function textDisplay(content: string): DiscordComponent {
  return { type: TYPE.text, content };
}

function truncate(text: string, max: number) {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function wallUrlFor(publicId: string): string {
  if (hasPublicSiteOrigin()) return absoluteUrl(`/threads/${publicId}`);
  return `https://chetmedia.com/threads/${publicId}`;
}

/**
 * Components V2 header (no relative `<t:ts:R>`):
 * ### {title}
 * <t:{unix}:f> · @{authorUsername}
 */
export function formatThreadDiscordText(post: ThreadWebhookPayload): string {
  const title = truncate(post.title.trim() || "ChetMedia", 200);
  const username = formatThreadUsername(post.authorUsername);
  const unix = Math.floor(post.publishedAt.getTime() / 1000);
  let content = `### ${title}\n<t:${unix}:f> · ${username}`;
  const body = post.description.trim();
  if (body) {
    const remaining = TEXT_DISPLAY_LIMIT - content.length - 2;
    content = `${content}\n\n${truncate(body, Math.max(0, remaining))}`;
  }
  return truncate(content, TEXT_DISPLAY_LIMIT);
}

/** Discord Components 2.0 payload: Container + text + gallery + divider + wall link. */
export function buildThreadDiscordComponents(post: ThreadWebhookPayload): DiscordComponent[] {
  const title = post.title.trim() || "ChetMedia";
  const wallUrl = wallUrlFor(post.publicId);
  const image =
    (post.imageUrl?.trim() ? absolutePublicUrl(post.imageUrl.trim()) : null) ||
    (post.thumbnailUrl?.trim() ? absolutePublicUrl(post.thumbnailUrl.trim()) : null);

  const children: DiscordComponent[] = [textDisplay(formatThreadDiscordText(post))];

  if (image) {
    children.push({
      type: TYPE.mediaGallery,
      items: [{ media: { url: image }, description: title.slice(0, 1024) || "image" }],
    });
  }

  children.push({ type: TYPE.separator, divider: true, spacing: 1 });
  children.push({
    type: TYPE.actionRow,
    components: [
      {
        type: TYPE.button,
        style: BUTTON_LINK,
        label: "Открыть на стене",
        url: wallUrl,
      },
    ],
  });

  return [
    {
      type: TYPE.container,
      accent_color: ACCENT_COLOR,
      components: children,
    },
  ];
}

/** Post a Components V2 Discord message for a wall thread. Returns message id when available. */
export async function sendThreadDiscordWebhook(
  post: ThreadWebhookPayload,
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const webhookUrl = getWebhookUrl();
  const components = buildThreadDiscordComponents(post);

  try {
    const url = new URL(webhookUrl);
    url.searchParams.set("wait", "true");
    url.searchParams.set("with_components", "true");

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flags: IS_COMPONENTS_V2,
        components,
      }),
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
