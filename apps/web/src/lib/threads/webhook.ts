import { absolutePublicUrl, absoluteUrl, hasPublicSiteOrigin } from "@/lib/site-url";
import { formatThreadFooter } from "@/lib/threads/format";

const ACCENT_COLOR = 0xff3b5c;
/** MessageFlags.IS_COMPONENTS_V2 — disables legacy content/embeds. */
const IS_COMPONENTS_V2 = 1 << 15;

const TYPE = {
  actionRow: 1,
  button: 2,
  section: 9,
  text: 10,
  thumbnail: 11,
  mediaGallery: 12,
  separator: 14,
  container: 17,
} as const;

const BUTTON_LINK = 5;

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

/** Discord Components 2.0 payload for a wall post (Container + Section + gallery + link). */
export function buildThreadDiscordComponents(post: ThreadWebhookPayload): DiscordComponent[] {
  const title = post.title.trim();
  const body = post.description.trim();
  const wallUrl = hasPublicSiteOrigin() ? absoluteUrl(`/threads/${post.publicId}`) : null;
  const image = post.imageUrl?.trim() ? absolutePublicUrl(post.imageUrl.trim()) : null;
  const thumb = post.thumbnailUrl?.trim() ? absolutePublicUrl(post.thumbnailUrl.trim()) : null;
  const footer = formatThreadFooter(post.authorUsername, post.publishedAt).slice(0, 200);

  const heading = title ? `## ${truncate(title, 200)}` : "Чредс";
  const remaining = 3900 - heading.length - footer.length - 8;
  const bodyText = body ? truncate(body, Math.max(0, remaining)) : "";

  const sectionChildren: DiscordComponent[] = [textDisplay(heading)];
  if (bodyText) sectionChildren.push(textDisplay(bodyText));
  sectionChildren.push(textDisplay(`-# ${footer}`));

  const accessory: DiscordComponent = thumb
    ? { type: TYPE.thumbnail, media: { url: thumb }, description: title.slice(0, 1024) || "thumbnail" }
    : wallUrl
      ? { type: TYPE.button, style: BUTTON_LINK, label: "Открыть на стене", url: wallUrl }
      : { type: TYPE.button, style: BUTTON_LINK, label: "ChetMedia", url: "https://chetmedia.com" };

  const inner: DiscordComponent[] = [
    {
      type: TYPE.section,
      components: sectionChildren.slice(0, 3),
      accessory,
    },
  ];

  if (image) {
    inner.push({
      type: TYPE.mediaGallery,
      items: [{ media: { url: image }, description: title.slice(0, 1024) || "image" }],
    });
  }

  if (wallUrl && thumb) {
    inner.push({ type: TYPE.separator, divider: true, spacing: 1 });
    inner.push({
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
  }

  return [
    {
      type: TYPE.container,
      accent_color: ACCENT_COLOR,
      components: inner,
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
