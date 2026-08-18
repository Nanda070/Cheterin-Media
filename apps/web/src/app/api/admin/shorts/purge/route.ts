import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { purgeExpiredShorts, SHORTS_TTL_DAYS } from "@/lib/shorts/purge";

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

/** POST /api/admin/shorts/purge — hard-delete shorts older than TTL (admin). */
export async function POST() {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;

  const { deleted } = purgeExpiredShorts();
  return NextResponse.json({
    ok: true,
    deleted,
    ttlDays: SHORTS_TTL_DAYS,
  });
}
