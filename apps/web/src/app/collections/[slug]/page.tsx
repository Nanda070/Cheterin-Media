import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { curatedCollections } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const row = getDb()
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.slug, slug))
    .get();
  if (!row || !row.published) notFound();
  let items: Array<{ slug?: string; title?: string; poster?: string }> = [];
  try {
    items = JSON.parse(row.itemsJson) as typeof items;
  } catch {
    items = [];
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 space-y-6">
      <Link href="/discover" className="text-sm text-[var(--muted)] hover:text-[var(--fg)]">
        ← Открытия
      </Link>
      <h1 className="text-3xl font-bold">{row.title}</h1>
      {row.description ? <p className="text-[var(--muted)]">{row.description}</p> : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((it, i) => (
          <li key={`${it.slug}-${i}`}>
            {it.slug ? (
              <Link
                href={`/anime/${it.slug}`}
                className="block rounded-xl border border-white/10 p-3 hover:border-[var(--accent)]/40"
              >
                {it.title || it.slug}
              </Link>
            ) : (
              <span>{it.title || "—"}</span>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
