export type ShikimoriAnime = {
  id: string;
  malId?: string | null;
  name: string;
  russian?: string | null;
  score?: number | null;
  status?: string | null;
  kind?: string | null;
  episodes?: number | null;
  episodesAired?: number | null;
  season?: string | null;
  url?: string | null;
  poster?: { originalUrl?: string | null; mainUrl?: string | null } | null;
  /** Landscape hero art (AniLibria episode preview / banner) when available. */
  backdrop?: string | null;
  genres?: { id: string; name: string; russian?: string | null }[] | null;
  description?: string | null;
  /** Wired stream providers that cover this title (unified catalog). */
  providers?: string[] | null;
};

export function animeSlug(anime: Pick<ShikimoriAnime, "id" | "name" | "russian">) {
  // Prefer latin title for stable URLs; keep AniLibria ids as "-al123"
  const raw = anime.name || anime.russian || "anime";
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "anime"}-${anime.id}`;
}

export function animeTitle(anime: Pick<ShikimoriAnime, "name" | "russian">) {
  return anime.russian || anime.name;
}

/** Premiere year from Shikimori `season` (`1995_winter`) or aired-on (`1995-10`). */
export function animeYear(
  anime: Pick<ShikimoriAnime, "season">,
): number | undefined {
  const raw = anime.season;
  if (!raw) return undefined;
  const m = String(raw).match(/(?:19|20)\d{2}/);
  if (!m) return undefined;
  const y = Number(m[0]);
  return Number.isFinite(y) ? y : undefined;
}

export function animePoster(anime: Pick<ShikimoriAnime, "poster">) {
  return anime.poster?.originalUrl || anime.poster?.mainUrl || null;
}

/** Prefer landscape backdrop for full-bleed heroes; fall back to poster. */
export function animeHeroImage(anime: Pick<ShikimoriAnime, "poster" | "backdrop">) {
  return anime.backdrop || animePoster(anime);
}
