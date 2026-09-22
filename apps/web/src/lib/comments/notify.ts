import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";
import { extractMentionUsernames, truncateQuotePreview } from "@/lib/comments/mentions";

export function commentHref(input: {
  slug?: string | null;
  episode?: number | null;
}): string | null {
  const slug = (input.slug || "").trim();
  if (slug && input.episode != null && input.episode >= 1) {
    return `/watch/${encodeURIComponent(slug)}/${input.episode}`;
  }
  if (slug) return `/anime/${encodeURIComponent(slug)}`;
  return null;
}

/** Notify quoted author + @mentioned users (in-app). Skips self. */
export function notifyCommentSocial(input: {
  commentId: string;
  authorId: string;
  authorUsername: string;
  body: string;
  episode?: number | null;
  slug?: string | null;
  quoteOfUserId?: string | null;
  quotePreview?: string | null;
}): void {
  const href = commentHref(input);
  const actor = `@${input.authorUsername}`;

  if (input.quoteOfUserId && input.quoteOfUserId !== input.authorId) {
    createNotification({
      userId: input.quoteOfUserId,
      type: "comment_quote",
      title: `${actor} процитировал тебя`,
      body: input.quotePreview
        ? truncateQuotePreview(input.quotePreview, 80)
        : truncateQuotePreview(input.body, 80),
      href,
      dedupeKey: `comment_quote:${input.commentId}`,
      channel: "inapp",
    });
  }

  const names = extractMentionUsernames(input.body);
  if (!names.length) return;

  const db = getDb();
  const nameList = sql.join(
    names.map((n) => sql`${n}`),
    sql`, `,
  );
  const rows = db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(sql`lower(${users.username}) in (${nameList})`)
    .all();

  const byLower = new Map(rows.map((r) => [r.username.toLowerCase(), r]));

  for (const name of names) {
    const target = byLower.get(name);
    if (!target || target.id === input.authorId) continue;
    createNotification({
      userId: target.id,
      type: "comment_mention",
      title: `${actor} упомянул тебя`,
      body: truncateQuotePreview(input.body, 100),
      href,
      dedupeKey: `comment_mention:${input.commentId}:${target.id}`,
      channel: "inapp",
    });
  }
}
