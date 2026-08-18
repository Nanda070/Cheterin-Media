import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { crawlShorts } from "@/lib/shorts/crawl";
import { markShortsCrawlRanToday } from "@/lib/shorts/settings";

async function requireAdminApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.canModerate) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

/** POST /api/admin/shorts/crawl — run YouTube crawl now (admin). */
export async function POST() {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;

  try {
    const result = await crawlShorts();
    markShortsCrawlRanToday();
    return NextResponse.json({
      ok: true,
      inserted: result.inserted,
      purged: result.purged,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "crawl_failed";
    const status = message.includes("YOUTUBE_API_KEY") ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
