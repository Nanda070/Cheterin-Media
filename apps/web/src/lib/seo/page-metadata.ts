import type { Metadata } from "next";
import { absoluteUrl } from "@/lib/site-url";

type PageMetaInput = {
  title: string;
  description: string;
  /** Path only, e.g. `/anime/foo-123` — resolved via metadataBase / SITE_URL. */
  canonicalPath: string;
  image?: string | null;
  /** openGraph.type; default `website`. Use `video.other` for watch pages. */
  ogType?: "website" | "video.other";
};

/** Shared title/description/OG/Twitter/canonical for public content pages. */
export function buildContentMetadata(input: PageMetaInput): Metadata {
  const canonical = absoluteUrl(input.canonicalPath);
  const images = input.image ? [{ url: input.image }] : undefined;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical },
    openGraph: {
      type: input.ogType ?? "website",
      title: input.title,
      description: input.description,
      url: canonical,
      siteName: "ChetMedia",
      locale: "ru_RU",
      images,
    },
    twitter: {
      card: input.image ? "summary_large_image" : "summary",
      title: input.title,
      description: input.description,
      images: input.image ? [input.image] : undefined,
    },
  };
}
