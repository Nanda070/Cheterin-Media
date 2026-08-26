"use client";

import { formatThreadFooter } from "@/lib/threads/format";

export type EmbedPreviewValues = {
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  authorUsername: string;
};

/** Client preview of the Discord Components 2.0 container we send via webhook. */
export function DiscordEmbedPreview({ values }: { values: EmbedPreviewValues }) {
  const title = values.title.trim() || "Заголовок";
  const description = values.description.trim() || "Описание…";
  const footer = formatThreadFooter(values.authorUsername || "admin");
  const image = values.imageUrl.trim();
  const thumb = values.thumbnailUrl.trim();

  return (
    <div className="overflow-hidden rounded-xl bg-[#2b2d31] text-left shadow-lg ring-1 ring-white/[.06]">
      <div className="flex">
        <div className="w-1 shrink-0 bg-[var(--accent)]" aria-hidden />
        <div className="min-w-0 flex-1 p-3">
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-bold leading-snug text-white">{title}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-snug text-[#dbdee1]">
                {description}
              </p>
              <p className="mt-2 text-[11px] text-[#949ba4]">{footer}</p>
            </div>
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumb}
                alt=""
                className="h-[72px] w-[72px] shrink-0 rounded-lg object-cover"
              />
            ) : null}
          </div>

          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image}
              alt=""
              className="mt-3 max-h-72 w-full rounded-lg object-cover"
            />
          ) : (
            <div className="mt-3 flex h-28 items-center justify-center rounded-lg bg-black/25 text-xs text-white/35">
              Media Gallery
            </div>
          )}

          <div className="mt-3 border-t border-white/[.08] pt-3">
            <span className="inline-flex items-center rounded-md bg-[#5865f2]/20 px-3 py-1.5 text-[13px] font-medium text-[#00a8fc]">
              Открыть на стене
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
