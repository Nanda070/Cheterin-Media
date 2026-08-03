import { desc, eq } from "drizzle-orm";
import { ShortsFeed } from "@/components/shorts-feed";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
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
  const db = getDb();
  const rows = db
    .select()
    .from(shorts)
    .where(eq(shorts.status, "published"))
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
    <main className="min-h-[calc(100dvh-4rem)] bg-black">
      <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
        <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-[var(--fg)]">
          | Шортс
        </h1>
        <p className="text-xs text-[var(--muted)]">свайп вверх / вниз</p>
      </div>
      <ShortsFeed
        initialItems={items}
        initialCursor={nextCursor}
        siteOrigin={siteOrigin()}
      />
    </main>
  );
}
