/**
 * HLS playlist URI rewriter (AUDIT-PLAN D10).
 *
 * Owns the playlist rewrite path only — DNS/fetch/allowlist stay in hls-policy
 * (D9 owns connect-time hardening). Every URI-bearing tag attribute and every
 * media URI line is resolved against the playlist base and forced through
 * `/api/proxy/hls` when the URL passes policy; disallowed URIs are dropped
 * (never left as upstream absolute URLs).
 */

import { HLS_AD_PATH_RE, parseAllowedHlsUrl } from "@/lib/proxy/hls-policy";

/** HLS tags that may carry a URI= attribute (RFC 8216 + common drafts). */
export const HLS_URI_ATTR_TAGS = [
  "EXT-X-KEY",
  "EXT-X-MAP",
  "EXT-X-MEDIA",
  "EXT-X-I-FRAME-STREAM-INF",
  "EXT-X-SESSION-KEY",
  "EXT-X-SESSION-DATA",
  "EXT-X-PART",
  "EXT-X-PRELOAD-HINT",
  "EXT-X-RENDITION-REPORT",
  "EXT-X-IMAGE-STREAM-INF",
] as const;

const URI_ATTR_RE = /\bURI=(?:"([^"]*)"|'([^']*)'|([^,\s"']+))/gi;

function isAdUri(absolute: string): boolean {
  try {
    const u = new URL(absolute);
    return HLS_AD_PATH_RE.test(u.pathname) || /[?&](?:ad|vast|promo)=/i.test(u.search);
  } catch {
    return false;
  }
}

/** Absolute allowlisted media URL → proxy path, or null to drop. */
export function proxyHlsUrl(absolute: string): string | null {
  const allowed = parseAllowedHlsUrl(absolute);
  if (!allowed.ok || isAdUri(absolute)) return null;
  return `/api/proxy/hls?url=${encodeURIComponent(absolute)}`;
}

function resolveAgainstBase(raw: string, base: URL): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed, base).toString();
  } catch {
    return null;
  }
}

/**
 * Rewrite every URI= on a tag line. Returns null when any URI fails policy
 * (drop the whole tag so the client never sees an upstream URL).
 * Tags without URI= are returned unchanged.
 */
export function rewriteTagUriAttributes(line: string, base: URL): string | null {
  const trimmed = line.trim();
  URI_ATTR_RE.lastIndex = 0;
  if (!URI_ATTR_RE.test(trimmed)) {
    URI_ATTR_RE.lastIndex = 0;
    return line;
  }
  URI_ATTR_RE.lastIndex = 0;

  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = URI_ATTR_RE.exec(trimmed)) !== null) {
    const rawUri = match[1] ?? match[2] ?? match[3] ?? "";
    const absolute = resolveAgainstBase(rawUri, base);
    if (!absolute) {
      URI_ATTR_RE.lastIndex = 0;
      return null;
    }
    const proxied = proxyHlsUrl(absolute);
    if (!proxied) {
      URI_ATTR_RE.lastIndex = 0;
      return null;
    }

    const quote = match[1] !== undefined ? '"' : match[2] !== undefined ? "'" : "";
    out += trimmed.slice(last, match.index);
    out += quote ? `URI=${quote}${proxied}${quote}` : `URI=${proxied}`;
    last = match.index + match[0].length;
  }
  URI_ATTR_RE.lastIndex = 0;
  out += trimmed.slice(last);

  // Preserve original leading/trailing whitespace style of the source line
  // when it only differed by EOL; otherwise emit the trimmed rewrite.
  if (line === trimmed) return out;
  const lead = line.match(/^\s*/)?.[0] ?? "";
  const trail = line.match(/\s*$/)?.[0] ?? "";
  return `${lead}${out}${trail}`;
}

/**
 * Full playlist rewrite: URI-bearing tags + media URI lines.
 * Ad cue tags / ad DATERANGE (+ following URI) are stripped as before.
 */
export function rewriteHlsPlaylist(body: string, playlistUrl: string): string {
  const base = new URL(playlistUrl);
  const out: string[] = [];
  let skipNextUri = false;

  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push(line);
      continue;
    }

    if (trimmed.startsWith("#")) {
      if (/EXT-X-DATERANGE/i.test(trimmed) && /CLASS="?ad/i.test(trimmed)) {
        skipNextUri = true;
        continue;
      }
      if (/EXT-X-SCTE35|EXT-X-CUE-OUT|EXT-X-CUE-IN/i.test(trimmed)) {
        continue;
      }

      // Any #EXT tag with URI= (KEY/MAP/MEDIA/I-FRAME-STREAM-INF/…)
      if (/\bURI=/i.test(trimmed)) {
        const rewritten = rewriteTagUriAttributes(line, base);
        if (rewritten === null) continue; // drop disallowed tag
        out.push(rewritten);
        continue;
      }

      out.push(line);
      continue;
    }

    if (skipNextUri) {
      skipNextUri = false;
      continue;
    }

    const absolute = resolveAgainstBase(trimmed, base);
    if (!absolute) {
      out.push(line);
      continue;
    }
    const proxied = proxyHlsUrl(absolute);
    if (!proxied) continue;
    out.push(proxied);
  }

  return out.join("\n");
}
