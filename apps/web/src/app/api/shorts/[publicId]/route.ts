import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
import { purgeExpiredShorts, shortsNotExpiredSql } from "@/lib/shorts/purge";
import { serializeShort } from "@/lib/shorts/serialize";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ publicId: string }> },
) {
  purgeExpiredShorts();

  const { publicId } = await ctx.params;
  const id = decodeURIComponent(publicId || "").trim();
  if (!id) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const row = getDb()
    .select()
    .from(shorts)
    .where(
      and(
        eq(shorts.publicId, id),
        eq(shorts.status, "published"),
        shortsNotExpiredSql(),
      ),
    )
    .get();

  if (!row) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json({ item: serializeShort(row) });
}
