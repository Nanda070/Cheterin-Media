import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ThreadCard } from "@/components/thread-card";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";
import { absoluteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ publicId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { publicId } = await params;
  const row = getDb()
    .select()
    .from(threads)
    .where(and(eq(threads.publicId, publicId), eq(threads.status, "published")))
    .get();
  if (!row) return { title: "Чредс" };
  return {
    title: row.title,
    description: row.description.slice(0, 160) || undefined,
    openGraph: {
      title: row.title,
      description: row.description.slice(0, 160) || undefined,
      url: absoluteUrl(`/threads/${row.publicId}`),
      images: row.imageUrl ? [{ url: row.imageUrl }] : undefined,
    },
  };
}

export default async function ThreadPostPage({ params }: Props) {
  const { publicId } = await params;
  const user = await getCurrentUser();
  const row = getDb()
    .select()
    .from(threads)
    .where(and(eq(threads.publicId, publicId), eq(threads.status, "published")))
    .get();

  if (!row) notFound();

  return (
    <div className="page-wrap py-8 md:py-10">
      <Link
        href="/threads"
        className="mb-5 inline-flex text-sm text-white/50 hover:text-white/80"
      >
        ← Все чредсы
      </Link>
      <div className="mx-auto max-w-3xl">
        <ThreadCard
          canDelete={Boolean(user?.canModerate)}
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
      </div>
    </div>
  );
}
