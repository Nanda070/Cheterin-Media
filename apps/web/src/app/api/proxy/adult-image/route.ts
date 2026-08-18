import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

function hostAllowed(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "hentaimama.io" ||
    h.endsWith(".hentaimama.io") ||
    h === "i0.wp.com" ||
    h === "i1.wp.com" ||
    h === "i2.wp.com" ||
    h.endsWith(".wp.com") ||
    h.endsWith("hanime.tv") ||
    h.endsWith("hanime-cdn.com") ||
    h.endsWith("nscdn.ml") ||
    h.endsWith("htv-services.com") ||
    h.endsWith("highwinds-cdn.com")
  );
}

function isAllowed(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const path = u.pathname.toLowerCase();
    if (!/\.(?:jpg|jpeg|png|webp|gif)(?:$|\?)/i.test(path)) return false;
    return hostAllowed(u.hostname);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user?.canViewAdult) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const raw = req.nextUrl.searchParams.get("url");
  if (!raw || !isAllowed(raw)) {
    return NextResponse.json({ error: "bad_url" }, { status: 400 });
  }

  try {
    const target = new URL(raw);
    const upstream = await fetch(target.toString(), {
      headers: {
        "User-Agent": UA,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: target.hostname.endsWith("hentaimama.io")
          ? "https://hentaimama.io/"
          : "https://hanime.tv/",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: "upstream", status: upstream.status },
        { status: upstream.status === 403 ? 403 : 502 },
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "not_image" }, { status: 502 });
    }

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    };
    const len = upstream.headers.get("content-length");
    if (len) headers["Content-Length"] = len;

    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "proxy_failed" },
      { status: 502 },
    );
  }
}
