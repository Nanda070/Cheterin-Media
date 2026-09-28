import { NextRequest, NextResponse } from "next/server";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { apiErrorResponse } from "@/lib/observability";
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
import {
  PROXY_BYTE_QUOTA,
  PROXY_CONCURRENT,
  inspectProxyByteQuota,
  logProxyEvent,
  releaseProxyConcurrent,
  shouldSampleProxyOkLog,
  trackProxyBodyStream,
  tryAcquireProxyConcurrent,
  wouldExceedProxyByteQuota,
  recordProxyBytes,
} from "@/lib/proxy/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Same-origin player only — no `Access-Control-Allow-Origin: *`.
 * External embed of proxied segments is not a product requirement; open CORS
 * would let third-party pages hotlink the relay.
 */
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
  const path = req.nextUrl.pathname;

  if (!(await tryAcquireProxyConcurrent(ip, PROXY_CONCURRENT))) {
    logProxyEvent({
      event: "proxy_deny_concurrent",
      ip,
      path,
      reason: "concurrent_limited",
      status: 429,
    });
    return deny("concurrent_limited", 429);
  }

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    void releaseProxyConcurrent(ip);
  };

  try {
    if (!(await allowRateLimit(`proxy:hls:${ip}`, HLS_RATE_LIMIT))) {
      logProxyEvent({
        event: "proxy_deny_rate",
        ip,
        path,
        reason: "rate_limited",
        status: 429,
      });
      release();
      return deny("rate_limited", 429);
    }

    const budget = await inspectProxyByteQuota(ip, PROXY_BYTE_QUOTA);
    if (budget.remaining <= 0) {
      logProxyEvent({
        event: "proxy_deny_bytes",
        ip,
        path,
        reason: "bandwidth_limited",
        status: 429,
        bytes: budget.used,
      });
      release();
      return deny("bandwidth_limited", 429);
    }

    const raw = req.nextUrl.searchParams.get("url");
    if (!raw) {
      release();
      return deny("bad_url");
    }

    const parsed = parseAllowedHlsUrl(raw);
    if (!parsed.ok) {
      logProxyEvent({
        event: "proxy_deny_policy",
        ip,
        path,
        reason: parsed.reason,
        status: 400,
      });
      release();
      return deny(parsed.reason);
    }

    const upstreamHost = parsed.url.hostname;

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
        logProxyEvent({
          event: "proxy_deny_policy",
          ip,
          path,
          host: upstreamHost,
          reason: upstream.reason,
          status,
        });
        release();
        return deny(upstream.reason, status);
      }

      const final = upstream.response;
      const finalUrl = upstream.finalUrl;

      if (!final.ok && final.status !== 206) {
        release();
        return NextResponse.json(
          { error: "upstream", status: final.status },
          {
            status: final.status === 403 || final.status === 410 ? final.status : 502,
            headers: {
              "Cache-Control": "no-store",
            },
          },
        );
      }

      const contentType = final.headers.get("content-type") || "";

      if (looksLikePlaylist(finalUrl, contentType)) {
        if (!playlistContentTypeAllowed(contentType)) {
          release();
          return deny("bad_content_type");
        }
        const limited = await readBodyLimited(final, HLS_MAX_PLAYLIST_BYTES);
        if (!limited.ok) {
          release();
          return deny("body_too_large", 413);
        }
        const byteLen = Buffer.byteLength(limited.text, "utf8");
        if (await wouldExceedProxyByteQuota(ip, byteLen, PROXY_BYTE_QUOTA)) {
          logProxyEvent({
            event: "proxy_deny_bytes",
            ip,
            path,
            host: upstreamHost,
            reason: "bandwidth_limited",
            status: 429,
            kind: "playlist",
            bytes: byteLen,
          });
          release();
          return deny("bandwidth_limited", 429);
        }
        await recordProxyBytes(ip, byteLen, PROXY_BYTE_QUOTA);
        // D10: full tag URI rewrite (sibling-owned module).
        const rewritten = rewriteHlsPlaylist(limited.text, finalUrl);
        if (shouldSampleProxyOkLog()) {
          logProxyEvent({
            event: "proxy_ok",
            ip,
            path,
            host: upstreamHost,
            kind: "playlist",
            bytes: byteLen,
            status: 200,
          });
        }
        release();
        return new NextResponse(rewritten, {
          status: 200,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl",
            "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
            "X-Accel-Buffering": "no",
          },
        });
      }

      if (!segmentContentTypeAllowed(contentType)) {
        release();
        return deny("bad_content_type");
      }

      const declaredLen = final.headers.get("content-length");
      if (declaredLen) {
        const n = Number(declaredLen);
        if (
          Number.isFinite(n) &&
          n > 0 &&
          (await wouldExceedProxyByteQuota(ip, n, PROXY_BYTE_QUOTA))
        ) {
          logProxyEvent({
            event: "proxy_deny_bytes",
            ip,
            path,
            host: upstreamHost,
            reason: "bandwidth_limited",
            status: 429,
            kind: "segment",
            bytes: n,
          });
          release();
          return deny("bandwidth_limited", 429);
        }
      }

      const limited = limitedBodyStream(final, HLS_MAX_SEGMENT_BYTES);
      if (!limited) {
        release();
        return deny("body_too_large", 413);
      }

      const remaining = (await inspectProxyByteQuota(ip, PROXY_BYTE_QUOTA)).remaining;
      const streamCap = Math.min(HLS_MAX_SEGMENT_BYTES, remaining > 0 ? remaining : 0);
      if (streamCap <= 0) {
        logProxyEvent({
          event: "proxy_deny_bytes",
          ip,
          path,
          host: upstreamHost,
          reason: "bandwidth_limited",
          status: 429,
          kind: "segment",
        });
        release();
        return deny("bandwidth_limited", 429);
      }

      const tracked = trackProxyBodyStream(limited, {
        ip,
        maxBytes: streamCap,
        byteQuota: PROXY_BYTE_QUOTA,
        onComplete: ({ bytes, truncated, error }) => {
          if (truncated || error) {
            logProxyEvent({
              event: truncated ? "proxy_deny_bytes" : "proxy_error",
              ip,
              path,
              host: upstreamHost,
              kind: "segment",
              bytes,
              reason: truncated
                ? "bandwidth_limited"
                : error instanceof Error
                  ? error.message
                  : "proxy_failed",
              status: truncated ? 429 : 502,
            });
          } else if (shouldSampleProxyOkLog()) {
            logProxyEvent({
              event: "proxy_ok",
              ip,
              path,
              host: upstreamHost,
              kind: "segment",
              bytes,
              status: final.status,
            });
          }
          release();
        },
      });

      const headers: Record<string, string> = {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
        "X-Accel-Buffering": "no",
      };
      const len = final.headers.get("content-length");
      const cr = final.headers.get("content-range");
      const ar = final.headers.get("accept-ranges");
      if (len) headers["Content-Length"] = len;
      if (cr) headers["Content-Range"] = cr;
      if (ar) headers["Accept-Ranges"] = ar;

      // Concurrent slot released in onComplete when the client finishes/cancels.
      return new NextResponse(tracked, {
        status: final.status,
        headers,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "proxy_failed";
      logProxyEvent({
        event: "proxy_error",
        ip,
        path,
        host: upstreamHost,
        reason: msg,
        status: msg === "body_too_large" ? 413 : 502,
      });
      release();
      if (msg === "body_too_large") return deny("body_too_large", 413);
      const res = apiErrorResponse(req, {
        error: msg,
        status: 502,
        cause: e,
        route: "/api/proxy/hls",
      });
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
  } catch (e) {
    release();
    const res = apiErrorResponse(req, {
      error: "internal",
      status: 500,
      cause: e,
      route: "/api/proxy/hls",
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
