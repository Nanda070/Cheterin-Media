"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ReportButton } from "@/components/report-button";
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
  pinned = false,
}: {
  post: ThreadCardData;
  canDelete?: boolean;
  pinned?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [likeCount, setLikeCount] = useState(0);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    void fetch(
      `/api/reactions?targetType=thread&targetId=${encodeURIComponent(post.publicId)}`,
    )
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { count?: number; liked?: boolean } | null) => {
        if (!data) return;
        setLikeCount(data.count ?? 0);
        setLiked(Boolean(data.liked));
      })
      .catch(() => undefined);
  }, [post.publicId]);

  const at =
    post.publishedAt instanceof Date
      ? post.publishedAt
      : new Date(post.publishedAt);
  const author = post.authorDisplayName || post.authorUsername;

  function toggleLike() {
    startTransition(async () => {
      try {
        const res = await fetch("/api/reactions", {
          method: liked ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetType: "thread",
            targetId: post.publicId,
            emoji: "❤️",
          }),
        });
        if (res.status === 401) {
          setError("Нужен вход");
          return;
        }
        if (!res.ok) return;
        setLiked(!liked);
        setLikeCount((c) => Math.max(0, c + (liked ? -1 : 1)));
      } catch {
        /* ignore */
      }
    });
  }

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
            className="inline-flex rounded-md bg-[#ff3b5c]/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-[#ff3b5c] ring-1 ring-[#ff3b5c]/35 hover:bg-[#ff3b5c]/25 hover:text-[#ff6b81]"
          >
            Новости 404 : Server Not Found
          </a>
          <h2 className="mt-1 text-lg font-semibold text-white md:text-xl">
            <Link href={`/threads/${post.publicId}`} className="hover:underline">
              {pinned ? (
                <span className="mr-1.5 text-[var(--accent)]" title="Закреплено">
                  📌
                </span>
              ) : null}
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

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            className={`rounded-full border px-3 py-1.5 text-sm transition ${
              liked
                ? "border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-white/10 text-white/60 hover:text-white"
            }`}
            disabled={pending}
            onClick={() => toggleLike()}
          >
            ❤️ {likeCount > 0 ? likeCount : ""}
          </button>
          <ReportButton targetType="thread" targetId={post.publicId} compact />
        </div>
      </div>
    </article>
  );
}
