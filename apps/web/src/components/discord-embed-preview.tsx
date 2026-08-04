"use client";

import { formatThreadFooter } from "@/lib/threads/format";

export type EmbedPreviewValues = {
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  authorUsername: string;
};

/** Client-side Discord-like embed preview. */
export function DiscordEmbedPreview({ values }: { values: EmbedPreviewValues }) {
  const title = values.title.trim() || "Заголовок";
  const description = values.description.trim() || "Описание…";
  const footer = formatThreadFooter(values.authorUsername || "admin");
  const image = values.imageUrl.trim();
  const thumb = values.thumbnailUrl.trim();

  return (
    <div className="overflow-hidden rounded-lg bg-[#2b2d31] text-left shadow-lg">
      <div className="flex">
        <div className="w-1 shrink-0 bg-[var(--accent)]" aria-hidden />
        <div className="min-w-0 flex-1 p-3 pr-3">
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold leading-snug text-[var(--accent)]">
                Новости 404 : Server Not Found
              </p>
              <p className="mt-1 text-[15px] font-semibold leading-snug text-white/95">
                {title}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#dbdee1]">
                {description}
              </p>
            </div>
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumb}
                alt=""
                className="h-16 w-16 shrink-0 rounded-md object-cover"
              />
            ) : null}
          </div>

          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image}
              alt=""
              className="mt-3 max-h-72 w-full rounded-md object-cover"
            />
          ) : (
            <div className="mt-3 flex h-28 items-center justify-center rounded-md bg-black/25 text-xs text-white/35">
              Большое изображение
            </div>
          )}

          <p className="mt-3 text-[11px] text-[#949ba4]">{footer}</p>
        </div>
      </div>
    </div>
  );
}
