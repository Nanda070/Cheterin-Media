import { NextRequest, NextResponse } from "next/server";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import {
  HLS_MAX_PLAYLIST_BYTES,
  HLS_MAX_SEGMENT_BYTES,
  HLS_RATE_LIMIT,
  fetchHlsUpstream,
  limitedBodyStream,
  looksLikePlaylist,
  parseAllowedHlsUrl,
  playlistContentTypeAllowed,
  readBodyLimited,
  segmentContentTypeAllowed,
} from "@/lib/proxy/hls-policy";
import { rewriteHlsPlaylist } from "@/lib/proxy/hls-playlist-rewrite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  try {
    const expectPlaylist = looksLikePlaylist(raw, "");
    const timeoutMs = expectPlaylist ? 15000 : 20000;
    // D9: resolve-once + connect to verified IP (Host/SNI preserved); one manual redirect hop.
    const upstream = await fetchHlsUpstream(parsed.url, {
      range: req.headers.get("range"),
      signal: AbortSignal.timeout(timeoutMs),
      maxRedirects: 1,
    });
    if (!upstream.ok) {
      const status = upstream.reason === "upstream_redirect" ? 502 : 400;
      return deny(upstream.reason, status);
    }

    const final = upstream.response;
    const finalUrl = upstream.finalUrl;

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
      // D10: full tag URI rewrite (sibling-owned module).
      const rewritten = rewriteHlsPlaylist(limited.text, finalUrl);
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
