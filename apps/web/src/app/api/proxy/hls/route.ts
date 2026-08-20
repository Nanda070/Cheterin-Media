import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_UPSTREAM_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "*/*",
};

/** Path fragments that typically belong to ad/preroll CDNs — drop from rewritten playlists. */
const AD_PATH_RE =
  /(?:^|\/)(?:ads?|advert|advertisement|preroll|midroll|postroll|vast|vmap|promo|banner|tracker)(?:\/|$)/i;

function upstreamHeadersFor(hostname: string): Record<string, string> {
  const headers = { ...DEFAULT_UPSTREAM_HEADERS };
  if (hostname.endsWith("animetop.info") || hostname.endsWith("animevost.org")) {
    headers.Referer = "https://animevost.org/";
    headers.Origin = "https://animevost.org";
  } else if (
    hostname.includes("kodik") ||
    hostname.endsWith("aniqit.com") ||
    hostname.includes("kodik-storage") ||
    hostname.endsWith("solodcdn.com")
  ) {
    headers.Referer = "https://kodikplayer.com/";
    headers.Origin = "https://kodikplayer.com";
  } else if (
    hostname.endsWith("bhcesh.me") ||
    hostname.endsWith("luxembd.ws") ||
    hostname.includes("collaps")
  ) {
    headers.Referer = "https://kinokrad.my/";
    headers.Origin = "https://kinokrad.my";
  } else if (hostname.includes("alloha") || hostname.includes("apbugall")) {
    headers.Referer = "https://alloha.tv/";
    headers.Origin = "https://alloha.tv";
  } else if (
    hostname === "gdvid.info" ||
    hostname.endsWith(".gdvid.info") ||
    hostname.endsWith("javprovider.com") ||
    hostname === "hentaimama.io" ||
    hostname.endsWith(".hentaimama.io")
  ) {
    headers.Referer = "https://hentaimama.io/";
    headers.Origin = "https://hentaimama.io";
  } else if (
    hostname.includes("hanime") ||
    hostname.endsWith("nscdn.ml") ||
    hostname.endsWith("htv-services.com") ||
    hostname.endsWith("highwinds-cdn.com")
  ) {
    headers.Referer = "https://hanime.tv/";
    headers.Origin = "https://hanime.tv";
  } else {
    headers.Referer = "https://anilibria.top/";
    headers.Origin = "https://anilibria.top";
  }
  return headers;
}

function hostAllowed(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.endsWith(".libria.fun") ||
    h === "libria.fun" ||
    h.endsWith(".anilibria.tv") ||
    h.endsWith(".anilibria.top") ||
    h.endsWith(".aniliberty.top") ||
    h === "anilibria.tv" ||
    h === "anilibria.top" ||
    h === "aniliberty.top" ||
    h === "www.anilibria.tv" ||
    // AnimeVost progressive MP4
    h === "video.animetop.info" ||
    h.endsWith(".animetop.info") ||
    h === "animetop.info" ||
    // Kodik CDN / player storage
    h.endsWith("kodik-storage.com") ||
    h.endsWith(".kodik-storage.com") ||
    h.endsWith("kodik.info") ||
    h.endsWith("kodik.biz") ||
    h.endsWith("kodikplayer.com") ||
    h.endsWith("aniqit.com") ||
    h.endsWith("solodcdn.com") ||
    h.endsWith("kodik-cdn.com") ||
    // Collaps / Alloha related CDNs (resolved URLs only)
    h.endsWith("bhcesh.me") ||
    h.endsWith("luxembd.ws") ||
    h.endsWith("alloha.tv") ||
    h.endsWith("apbugall.org") ||
    h.includes("videocdn") ||
    h.includes("cdnfilms") ||
    h.includes("svetacdn") ||
    // hanime.tv / htv CDN (18+ bridge — gated in app pages)
    h.endsWith("hanime.tv") ||
    h.includes("hanime") ||
    h.endsWith("hanime-cdn.com") ||
    h.endsWith("nscdn.ml") ||
    h.endsWith("htv-services.com") ||
    h.endsWith("highwinds-cdn.com") ||
    h.endsWith("freeanimehentai.net") ||
    h.endsWith("streamable.cloud") ||
    // HentaiMama MP4 / HLS CDNs (18+ /hentai player only)
    h === "gdvid.info" ||
    h.endsWith(".gdvid.info") ||
    h.endsWith("javprovider.com") ||
    h === "hentaimama.io" ||
    h.endsWith(".hentaimama.io")
  );
}

function isAllowed(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    if (AD_PATH_RE.test(u.pathname)) return false;
    return hostAllowed(u.hostname);
  } catch {
    return false;
  }
}

function looksLikePlaylist(raw: string, contentType: string) {
  const path = raw.split("?")[0].toLowerCase();
  return (
    path.endsWith(".m3u8") ||
    contentType.includes("mpegurl") ||
    contentType.includes("m3u8")
  );
}

function isAdSegmentLine(absolute: string) {
  try {
    const u = new URL(absolute);
    return AD_PATH_RE.test(u.pathname) || /[?&](?:ad|vast|promo)=/i.test(u.search);
  } catch {
    return false;
  }
}

function rewritePlaylist(body: string, playlistUrl: string) {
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
      // Drop ad-marker tags when present
      if (/EXT-X-DATERANGE/i.test(trimmed) && /CLASS="?ad/i.test(trimmed)) {
        skipNextUri = true;
        continue;
      }
      if (/EXT-X-SCTE35|EXT-X-CUE-OUT|EXT-X-CUE-IN/i.test(trimmed)) {
        continue;
      }
      out.push(line);
      continue;
    }
    if (skipNextUri) {
      skipNextUri = false;
      continue;
    }
    try {
      const absolute = new URL(trimmed, base).toString();
      if (isAdSegmentLine(absolute) || !isAllowed(absolute)) {
        continue;
      }
      out.push(`/api/proxy/hls?url=${encodeURIComponent(absolute)}`);
    } catch {
      out.push(line);
    }
  }
  return out.join("\n");
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw || !isAllowed(raw)) {
    return NextResponse.json({ error: "bad_url" }, { status: 400 });
  }

  try {
    const target = new URL(raw);
    const range = req.headers.get("range");
    const upstreamHeaders: Record<string, string> = upstreamHeadersFor(target.hostname);
    if (range) upstreamHeaders.Range = range;

    const looksPlaylist = looksLikePlaylist(raw, "");
    const timeoutMs = looksPlaylist ? 15000 : 20000;
    const upstream = await fetch(raw, {
      headers: upstreamHeaders,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { error: "upstream", status: upstream.status },
        {
          status: upstream.status === 403 || upstream.status === 410 ? upstream.status : 502,
          headers: {
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
        },
      );
    }

    const contentType = upstream.headers.get("content-type") || "";

    if (looksLikePlaylist(raw, contentType)) {
      const text = await upstream.text();
      const rewritten = rewritePlaylist(text, raw);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          // Never let Cloudflare/edge cache playlists (stale keys break seekers).
          "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
          "X-Accel-Buffering": "no",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    const headers: Record<string, string> = {
      "Content-Type": contentType || "video/mp2t",
      // no-store: CF must not cache Range/HLS segments (breaks scrubbing / partial responses).
      "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    };
    const len = upstream.headers.get("content-length");
    const cr = upstream.headers.get("content-range");
    const ar = upstream.headers.get("accept-ranges");
    if (len) headers["Content-Length"] = len;
    if (cr) headers["Content-Range"] = cr;
    if (ar) headers["Accept-Ranges"] = ar;

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "proxy_failed" },
      { status: 502 },
    );
  }
}
