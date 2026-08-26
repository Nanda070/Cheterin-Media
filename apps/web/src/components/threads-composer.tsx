"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  DiscordEmbedPreview,
  type EmbedPreviewValues,
} from "@/components/discord-embed-preview";

const TITLE_MAX = 256;
const DESC_MAX = 4096;

export function ThreadsComposer({ authorUsername }: { authorUsername: string }) {
  const router = useRouter();
  const imageFileRef = useRef<HTMLInputElement>(null);
  const thumbFileRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState<"image" | "thumb" | null>(null);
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

  const busy = pending || uploading !== null;

  async function uploadFile(file: File, kind: "image" | "thumb") {
    setError(null);
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/threads/upload", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        url?: string;
        maxMb?: number;
      };
      if (!res.ok || !data.url) {
        setError(
          data.error === "too_large"
            ? `Максимум ${data.maxMb ?? 8} МБ`
            : data.error === "only_images"
              ? "Только JPG, PNG, WEBP, GIF"
              : "Не удалось загрузить файл",
        );
        return;
      }
      if (kind === "image") setImageUrl(data.url);
      else setThumbnailUrl(data.url);
    } catch {
      setError("Сеть недоступна");
    } finally {
      setUploading(null);
    }
  }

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
          disabled={busy}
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
              disabled={busy}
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
              disabled={busy}
            />
          </label>

          <div>
            <span className="mb-1.5 block text-sm text-white/60">
              URL изображения (большая фотка)
            </span>
            <div className="flex gap-2">
              <input
                className="input min-w-0 flex-1"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://… или загрузите файл"
                disabled={busy}
              />
              <input
                ref={imageFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void uploadFile(f, "image");
                }}
              />
              <button
                type="button"
                className="icon-btn shrink-0"
                title="Прикрепить файл"
                aria-label="Прикрепить большое изображение"
                disabled={busy}
                onClick={() => imageFileRef.current?.click()}
              >
                {uploading === "image" ? "…" : <PaperclipIcon />}
              </button>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-sm text-white/60">
              URL миниатюры (фотка справа)
            </span>
            <div className="flex gap-2">
              <input
                className="input min-w-0 flex-1"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://… или загрузите файл"
                disabled={busy}
              />
              <input
                ref={thumbFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void uploadFile(f, "thumb");
                }}
              />
              <button
                type="button"
                className="icon-btn shrink-0"
                title="Прикрепить файл"
                aria-label="Прикрепить миниатюру"
                disabled={busy}
                onClick={() => thumbFileRef.current?.click()}
              >
                {uploading === "thumb" ? "…" : <PaperclipIcon />}
              </button>
            </div>
          </div>

          {error ? <p className="text-sm text-red-400">{error}</p> : null}
          {discordWarn ? (
            <p className="text-sm text-amber-300/90">{discordWarn}</p>
          ) : null}

          <button
            type="button"
            className="btn btn-primary"
            onClick={publish}
            disabled={busy || !title.trim()}
          >
            {pending ? "Публикация…" : "Опубликовать"}
          </button>
        </div>

        <div>
          <p className="mb-2 text-sm text-white/50">Preview · Discord Components 2.0</p>
          <DiscordEmbedPreview values={preview} />
        </div>
      </div>
    </section>
  );
}

function PaperclipIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M21.44 11.05l-8.49 8.49a5.25 5.25 0 01-7.42-7.42l9.19-9.19a3.5 3.5 0 014.95 4.95l-9.2 9.19a1.75 1.75 0 01-2.47-2.47l8.49-8.48"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
