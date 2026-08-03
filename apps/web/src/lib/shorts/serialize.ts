import type { Short } from "@/lib/db/schema";

export type ShortCard = {
  id: string;
  publicId: string;
  platform: string;
  externalId: string;
  title: string;
  description: string | null;
  thumbUrl: string | null;
  durationSec: number | null;
  channelTitle: string | null;
  shikimoriId: number | null;
  animeSlug: string | null;
  animeTitle: string | null;
  matchScore: number | null;
  status: string;
  publishedAt: string;
};

export function serializeShort(row: Short): ShortCard {
  return {
    id: row.id,
    publicId: row.publicId,
    platform: row.platform,
    externalId: row.externalId,
    title: row.title,
    description: row.description,
    thumbUrl: row.thumbUrl,
    durationSec: row.durationSec,
    channelTitle: row.channelTitle,
    shikimoriId: row.shikimoriId,
    animeSlug: row.animeSlug,
    animeTitle: row.animeTitle,
    matchScore: row.matchScore,
    status: row.status,
    publishedAt:
      row.publishedAt instanceof Date
        ? row.publishedAt.toISOString()
        : new Date(row.publishedAt as unknown as number).toISOString(),
  };
}

export function stripHashtags(title: string) {
  return title
    .replace(/#[\p{L}\p{N}_]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function youtubeEmbedSrc(externalId: string, autoplay: boolean) {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://chetmedia.com";
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
    controls: "0",
    disablekb: "1",
    fs: "0",
    iv_load_policy: "3",
    cc_load_policy: "0",
    autoplay: autoplay ? "1" : "0",
    enablejsapi: "1",
    origin,
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(externalId)}?${params}`;
}
