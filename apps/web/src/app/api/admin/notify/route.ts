import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { notifyDeliveryLog } from "@/lib/db/schema";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const rows = getDb()
    .select()
    .from(notifyDeliveryLog)
    .orderBy(desc(notifyDeliveryLog.createdAt))
    .limit(200)
    .all();
  return NextResponse.json({
    deliveries: rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      channel: r.channel,
      dedupeKey: r.dedupeKey,
      ok: r.ok,
      error: r.error,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}
