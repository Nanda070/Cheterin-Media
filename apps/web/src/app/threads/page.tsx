import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { ThreadCard } from "@/components/thread-card";
import { ThreadsComposer } from "@/components/threads-composer";
import { FeatureDisabled } from "@/components/feature-disabled";
import { getCurrentUser } from "@/lib/auth/session";
import { isFeatureEnabled } from "@/lib/features/flags";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";
import { DISCORD_INVITE } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Чредс",
  description: "Новости 404 : Server Not Found — стена ChetMedia",
};

export default async function ThreadsPage() {
  if (!isFeatureEnabled("threads")) {
    return <FeatureDisabled label="Чредs" />;
  }

  const user = await getCurrentUser();
  const db = getDb();
  const rows = db
    .select()
    .from(threads)
    .where(eq(threads.status, "published"))
    .orderBy(desc(threads.pinned), desc(threads.publishedAt))
    .limit(50)
    .all();

  return (
    <div className="page-wrap py-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="section-title !text-3xl md:!text-4xl">
            <span className="section-bar" />
            Чредс
          </h1>
          <p className="section-sub !mt-4 md:!mt-5">
            <a
              href={DISCORD_INVITE}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex rounded-md bg-[#ff3b5c]/15 px-2.5 py-1 text-sm font-semibold text-[#ff3b5c] ring-1 ring-[#ff3b5c]/35 hover:bg-[#ff3b5c]/25 hover:text-[#ff6b81]"
            >
              Новости 404 : Server Not Found
            </a>
          </p>
        </div>
      </div>

      {user?.canModerate ? <ThreadsComposer authorUsername={user.username} /> : null}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/[.1] px-5 py-10 text-center text-white/45">
          Пока нет постов. {user?.canModerate ? "Опубликуйте первый чредс." : ""}
        </p>
      ) : (
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          {rows.map((row) => (
            <ThreadCard
              key={row.id}
              canDelete={Boolean(user?.canModerate)}
              pinned={Boolean(row.pinned)}
              post={{
                publicId: row.publicId,
                title: row.title,
                description: row.description,
                imageUrl: row.imageUrl,
                thumbnailUrl: row.thumbnailUrl,
                authorUsername: row.authorUsername,
                authorDisplayName: row.authorDisplayName,
                publishedAt: row.publishedAt,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
