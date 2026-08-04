"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  DiscordEmbedPreview,
  type EmbedPreviewValues,
} from "@/components/discord-embed-preview";

const TITLE_MAX = 256;
const DESC_MAX = 4096;

export function ThreadsComposer({ authorUsername }: { authorUsername: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [discordWarn, setDiscordWarn] = useState<string | null>(null);

  const preview: EmbedPreviewValues = {
    title,
    description,
    imageUrl,
    thumbnailUrl,
    authorUsername,
  };

  function publish() {
    setError(null);
    setDiscordWarn(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/threads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, description, imageUrl, thumbnailUrl }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          discord?: { ok?: boolean; error?: string };
        };
        if (!res.ok) {
          setError(data.error || "Не удалось опубликовать");
          return;
        }
        if (data.discord && data.discord.ok === false) {
          setDiscordWarn(
            data.discord.error ||
              "Пост на сайте создан, но Discord webhook не отправился",
          );
        }
        setTitle("");
        setDescription("");
        setImageUrl("");
        setThumbnailUrl("");
        setOpen(false);
        router.refresh();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  if (!open) {
    return (
      <div className="mb-6">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setOpen(true)}
        >
          Опубликовать пост
        </button>
        {discordWarn ? (
          <p className="mt-2 text-sm text-amber-300/90">{discordWarn}</p>
        ) : null}
      </div>
    );
  }

  return (
    <section className="mb-8 rounded-2xl border border-white/[.08] bg-[#0e0e0e] p-4 md:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Новый чредс</h2>
        <button
          type="button"
          className="btn btn-ghost px-3 py-1.5 text-sm"
          onClick={() => setOpen(false)}
          disabled={pending}
        >
          Закрыть
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm text-white/60">
              Заголовок (макс. {TITLE_MAX} символов)
            </span>
            <input
              className="input w-full"
              value={title}
              maxLength={TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Заголовок"
              disabled={pending}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm text-white/60">
              Описание (макс. {DESC_MAX} символов)
            </span>
            <textarea
              className="input min-h-[140px] w-full resize-y"
              value={description}
              maxLength={DESC_MAX}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Текст поста"
              disabled={pending}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm text-white/60">
              URL изображения (большая фотка)
            </span>
            <input
              className="input w-full"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://…"
              disabled={pending}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm text-white/60">
              URL миниатюры (фотка справа)
            </span>
            <input
              className="input w-full"
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
              placeholder="https://…"
              disabled={pending}
            />
          </label>

          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          {discordWarn ? (
            <p className="text-sm text-amber-300/90">{discordWarn}</p>
          ) : null}

          <button
            type="button"
            className="btn btn-primary"
            onClick={publish}
            disabled={pending || !title.trim()}
          >
            {pending ? "Публикация…" : "Опубликовать"}
          </button>
        </div>

        <div>
          <p className="mb-2 text-sm text-white/50">Preview embed</p>
          <DiscordEmbedPreview values={preview} />
        </div>
      </div>
    </section>
  );
}
