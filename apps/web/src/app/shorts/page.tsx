import { and, desc, eq } from "drizzle-orm";
import { ShortsGate } from "@/components/shorts-gate";
import { FeatureDisabled } from "@/components/feature-disabled";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
import { isFeatureEnabled } from "@/lib/features/flags";
import { shortsNotExpiredSql } from "@/lib/shorts/purge";
import { serializeShort } from "@/lib/shorts/serialize";

export const dynamic = "force-dynamic";

function siteOrigin() {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    "https://chetmedia.com"
  ).replace(/\/$/, "");
}

export default function ShortsPage() {
  if (!isFeatureEnabled("shorts")) {
    return <FeatureDisabled label="Шортс" />;
  }

  const db = getDb();
  const rows = db
    .select()
    .from(shorts)
    .where(and(eq(shorts.status, "published"), shortsNotExpiredSql()))
    .orderBy(desc(shorts.publishedAt))
    .limit(12)
    .all();

  const items = rows.map(serializeShort);
  const nextCursor =
    rows.length === 12
      ? rows[rows.length - 1]!.publishedAt instanceof Date
        ? rows[rows.length - 1]!.publishedAt.toISOString()
        : new Date(rows[rows.length - 1]!.publishedAt as unknown as number).toISOString()
      : null;

  return (
    <ShortsGate
      initialItems={items}
      initialCursor={nextCursor}
      siteOrigin={siteOrigin()}
    />
  );
}
