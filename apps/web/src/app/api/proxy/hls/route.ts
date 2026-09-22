import { NextRequest, NextResponse } from "next/server";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import {
  HLS_AD_PATH_RE,
  HLS_MAX_PLAYLIST_BYTES,
  HLS_MAX_SEGMENT_BYTES,
  HLS_RATE_LIMIT,
  assertResolvedPublic,
  limitedBodyStream,
  looksLikePlaylist,
  parseAllowedHlsUrl,
  playlistContentTypeAllowed,
  readBodyLimited,
  segmentContentTypeAllowed,
  upstreamHeadersFor,
} from "@/lib/proxy/hls-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAdSegmentLine(absolute: string) {
  try {
    const u = new URL(absolute);
    return HLS_AD_PATH_RE.test(u.pathname) || /[?&](?:ad|vast|promo)=/i.test(u.search);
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
      const allowed = parseAllowedHlsUrl(absolute);
      if (isAdSegmentLine(absolute) || !allowed.ok) {
        continue;
      }
      out.push(`/api/proxy/hls?url=${encodeURIComponent(absolute)}`);
    } catch {
      out.push(line);
    }
  }
  return out.join("\n");
}

function deny(reason: string, status = 400) {
  return NextResponse.json(
    { error: reason },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function GET(req: NextRequest) {
  const ip = clientIpFromHeaders(req);
  if (!(await allowRateLimit(`proxy:hls:${ip}`, HLS_RATE_LIMIT))) {
    return deny("rate_limited", 429);
  }

  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) return deny("bad_url");

  const parsed = parseAllowedHlsUrl(raw);
  if (!parsed.ok) return deny(parsed.reason);

  const dnsCheck = await assertResolvedPublic(parsed.url.hostname);
  if (!dnsCheck.ok) return deny(dnsCheck.reason);

  try {
    const target = parsed.url;
    const range = req.headers.get("range");
    const upstreamHeaders: Record<string, string> = upstreamHeadersFor(target.hostname);
    if (range) upstreamHeaders.Range = range;

    const expectPlaylist = looksLikePlaylist(raw, "");
    const timeoutMs = expectPlaylist ? 15000 : 20000;
    const upstream = await fetch(raw, {
      headers: upstreamHeaders,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    // Follow one hop only if Location stays on allowlist + public DNS
    let final = upstream;
    let finalUrl = raw;
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const loc = upstream.headers.get("location");
      if (!loc) return deny("upstream_redirect", 502);
      const abs = new URL(loc, raw).toString();
      const reParsed = parseAllowedHlsUrl(abs);
      if (!reParsed.ok) return deny(reParsed.reason);
      const reDns = await assertResolvedPublic(reParsed.url.hostname);
      if (!reDns.ok) return deny(reDns.reason);
      const reHeaders = upstreamHeadersFor(reParsed.url.hostname);
      if (range) reHeaders.Range = range;
      final = await fetch(abs, {
        headers: reHeaders,
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      finalUrl = abs;
      if ([301, 302, 303, 307, 308].includes(final.status)) {
        return deny("upstream_redirect", 502);
      }
    }

    if (!final.ok && final.status !== 206) {
      return NextResponse.json(
        { error: "upstream", status: final.status },
        {
          status: final.status === 403 || final.status === 410 ? final.status : 502,
          headers: {
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          },
        },
      );
    }

    const contentType = final.headers.get("content-type") || "";

    if (looksLikePlaylist(finalUrl, contentType)) {
      if (!playlistContentTypeAllowed(contentType)) {
        return deny("bad_content_type");
      }
      const limited = await readBodyLimited(final, HLS_MAX_PLAYLIST_BYTES);
      if (!limited.ok) return deny("body_too_large", 413);
      const rewritten = rewritePlaylist(limited.text, finalUrl);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl",
          "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
          "X-Accel-Buffering": "no",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    if (!segmentContentTypeAllowed(contentType)) {
      return deny("bad_content_type");
    }

    const stream = limitedBodyStream(final, HLS_MAX_SEGMENT_BYTES);
    if (!stream) return deny("body_too_large", 413);

    const headers: Record<string, string> = {
      "Content-Type": contentType || "video/mp2t",
      "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    };
    const len = final.headers.get("content-length");
    const cr = final.headers.get("content-range");
    const ar = final.headers.get("accept-ranges");
    if (len) headers["Content-Length"] = len;
    if (cr) headers["Content-Range"] = cr;
    if (ar) headers["Accept-Ranges"] = ar;

    return new NextResponse(stream, {
      status: final.status,
      headers,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "proxy_failed";
    if (msg === "body_too_large") return deny("body_too_large", 413);
    return NextResponse.json(
      { error: msg },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
