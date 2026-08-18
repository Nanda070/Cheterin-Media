import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getShortsCrawlSettings,
  updateShortsCrawlSettings,
} from "@/lib/shorts/settings";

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

/** GET /api/admin/shorts/settings */
export async function GET() {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;
  return NextResponse.json({ settings: getShortsCrawlSettings() });
}

/** PATCH /api/admin/shorts/settings — update MSK crawl schedule */
export async function PATCH(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;

  let body: {
    crawlEnabled?: boolean;
    crawlHourMsk?: number;
    crawlMinuteMsk?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const settings = updateShortsCrawlSettings({
    crawlEnabled: typeof body.crawlEnabled === "boolean" ? body.crawlEnabled : undefined,
    crawlHourMsk:
      typeof body.crawlHourMsk === "number" ? body.crawlHourMsk : undefined,
    crawlMinuteMsk:
      typeof body.crawlMinuteMsk === "number" ? body.crawlMinuteMsk : undefined,
  });

  return NextResponse.json({ ok: true, settings });
}
