import { and, desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ShortsGate } from "@/components/shorts-gate";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
import { purgeExpiredShorts, shortsNotExpiredSql } from "@/lib/shorts/purge";
import { serializeShort } from "@/lib/shorts/serialize";

export const dynamic = "force-dynamic";

function siteOrigin() {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    "https://chetmedia.com"
  ).replace(/\/$/, "");
}

export default async function ShortByIdPage({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  purgeExpiredShorts();

  const { publicId: raw } = await params;
  const publicId = decodeURIComponent(raw || "").trim();
  if (!publicId) notFound();

  const db = getDb();
  const focus = db
    .select()
    .from(shorts)
    .where(
      and(
        eq(shorts.publicId, publicId),
        eq(shorts.status, "published"),
        shortsNotExpiredSql(),
      ),
    )
    .get();
  if (!focus) notFound();

  const rest = db
    .select()
    .from(shorts)
    .where(and(eq(shorts.status, "published"), shortsNotExpiredSql()))
    .orderBy(desc(shorts.publishedAt))
    .limit(12)
    .all()
    .filter((r) => r.publicId !== focus.publicId);

  const rows = [focus, ...rest].slice(0, 12);
  const items = rows.map(serializeShort);
  const nextCursor =
    rest.length >= 11
      ? rest[rest.length - 1]!.publishedAt instanceof Date
        ? rest[rest.length - 1]!.publishedAt.toISOString()
        : new Date(rest[rest.length - 1]!.publishedAt as unknown as number).toISOString()
      : null;

  return (
    <ShortsGate
      initialItems={items}
      initialCursor={nextCursor}
      focusPublicId={publicId}
      siteOrigin={siteOrigin()}
    />
  );
}
