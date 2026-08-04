"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DISCORD_INVITE } from "@/lib/utils";
import { formatThreadWallDate } from "@/lib/threads/format";

export type ThreadCardData = {
  publicId: string;
  title: string;
  description: string;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  authorUsername: string;
  authorDisplayName: string | null;
  publishedAt: string | Date;
};

export function ThreadCard({
  post,
  canDelete = false,
}: {
  post: ThreadCardData;
  canDelete?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const at =
    post.publishedAt instanceof Date
      ? post.publishedAt
      : new Date(post.publishedAt);
  const author = post.authorDisplayName || post.authorUsername;

  function deletePost() {
    if (!confirm("Удалить этот чредс с сайта?")) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/threads/${post.publicId}`, {
          method: "DELETE",
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Не удалось удалить");
          return;
        }
        router.push("/threads");
        router.refresh();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <article
      id={post.publicId}
      className="overflow-hidden rounded-2xl border border-white/[.07] bg-[#0e0e0e]"
    >
      <div className="flex items-start justify-between gap-3 border-b border-white/[.05] px-4 py-3 md:px-5">
        <div className="min-w-0">
          <a
            href={DISCORD_INVITE}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium uppercase tracking-wide text-[var(--accent)] hover:underline"
          >
            Новости 404 : Server Not Found
          </a>
          <h2 className="mt-1 text-lg font-semibold text-white md:text-xl">
            <Link href={`/threads/${post.publicId}`} className="hover:underline">
              {post.title}
            </Link>
          </h2>
          <p className="mt-1 text-sm text-white/45">
            @{post.authorUsername}
            {author !== post.authorUsername ? ` · ${author}` : ""}
            {" · "}
            {formatThreadWallDate(at)}
          </p>
        </div>
        {canDelete ? (
          <button
            type="button"
            className="shrink-0 rounded-full border border-red-500/30 px-3 py-1.5 text-xs text-red-300 transition hover:border-red-400 hover:bg-red-500/10 disabled:opacity-50"
            onClick={deletePost}
            disabled={pending}
          >
            {pending ? "…" : "Удалить"}
          </button>
        ) : null}
      </div>

      <div className="px-4 py-4 md:px-5">
        {post.description ? (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-white/80">
            {post.description}
          </p>
        ) : null}

        <div className="mt-4 flex gap-3">
          <div className="min-w-0 flex-1">
            {post.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={post.imageUrl}
                alt=""
                className="max-h-[420px] w-full rounded-xl object-cover"
              />
            ) : null}
          </div>
          {post.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.thumbnailUrl}
              alt=""
              className="hidden h-24 w-24 shrink-0 rounded-xl object-cover sm:block"
            />
          ) : null}
        </div>

        {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}

        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <Link
            href={`/threads/${post.publicId}`}
            className="text-[var(--accent)] hover:underline"
          >
            Открыть на стене
          </Link>
          <a
            href={DISCORD_INVITE}
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/50 hover:text-white/80"
          >
            discord.gg/cheterin
          </a>
        </div>
      </div>
    </article>
  );
}
