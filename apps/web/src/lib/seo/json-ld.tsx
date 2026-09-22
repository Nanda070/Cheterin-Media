import { absoluteUrl } from "@/lib/site-url";

/** Safe JSON-LD script tag for search engines. */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

type TvSeriesInput = {
  name: string;
  description?: string | null;
  image?: string | null;
  urlPath: string;
  alternativeName?: string | null;
  genre?: string[];
  numberOfEpisodes?: number | null;
  aggregateRating?: number | null;
};

/** schema.org TVSeries for anime title pages. */
export function buildTvSeriesJsonLd(input: TvSeriesInput): Record<string, unknown> {
  const url = absoluteUrl(input.urlPath);
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: input.name,
    url,
  };
  if (input.description) ld.description = input.description;
  if (input.image) ld.image = input.image;
  if (input.alternativeName) ld.alternateName = input.alternativeName;
  if (input.genre?.length) ld.genre = input.genre;
  if (input.numberOfEpisodes && input.numberOfEpisodes > 0) {
    ld.numberOfEpisodes = input.numberOfEpisodes;
  }
  if (input.aggregateRating != null && input.aggregateRating > 0) {
    ld.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: input.aggregateRating,
      bestRating: 10,
      worstRating: 1,
    };
  }
  return ld;
}

type VideoObjectInput = {
  name: string;
  description?: string | null;
  image?: string | null;
  urlPath: string;
  seriesName: string;
  episodeNumber: number;
  seriesUrlPath: string;
};

/** schema.org VideoObject (+ partOfSeries) for watch episode pages. */
export function buildVideoObjectJsonLd(input: VideoObjectInput): Record<string, unknown> {
  const url = absoluteUrl(input.urlPath);
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: input.name,
    url,
    embedUrl: url,
    partOfSeries: {
      "@type": "TVSeries",
      name: input.seriesName,
      url: absoluteUrl(input.seriesUrlPath),
    },
    episodeNumber: input.episodeNumber,
  };
  if (input.description) ld.description = input.description;
  if (input.image) {
    ld.thumbnailUrl = input.image;
    ld.image = input.image;
  }
  return ld;
}
