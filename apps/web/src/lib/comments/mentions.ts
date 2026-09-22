/** @username tokens in comment bodies (matches register rules: 3–24 Latin/digit/_). */
const MENTION_RE = /@([a-zA-Z0-9_]{3,24})\b/g;

export const MAX_COMMENT_MENTIONS = 5;

/** Unique mention usernames (lowercase), capped. */
export function extractMentionUsernames(body: string, max = MAX_COMMENT_MENTIONS): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(MENTION_RE)) {
    const name = (m[1] || "").toLowerCase();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    found.push(name);
    if (found.length >= max) break;
  }
  return found;
}

/** Split body into plain text and @mention segments for rendering. */
export function splitMentionSegments(
  body: string,
): Array<{ type: "text"; value: string } | { type: "mention"; value: string }> {
  const out: Array<{ type: "text"; value: string } | { type: "mention"; value: string }> = [];
  let last = 0;
  for (const m of body.matchAll(MENTION_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) {
      out.push({ type: "text", value: body.slice(last, idx) });
    }
    out.push({ type: "mention", value: m[1] || "" });
    last = idx + m[0].length;
  }
  if (last < body.length) {
    out.push({ type: "text", value: body.slice(last) });
  }
  if (!out.length) {
    out.push({ type: "text", value: body });
  }
  return out;
}

export function truncateQuotePreview(body: string, max = 140): string {
  const t = body.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}
