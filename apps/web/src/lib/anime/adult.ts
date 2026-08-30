import type { AnicliReleaseCard } from "@/lib/anicli/client";
import type { CatalogGenreMeta } from "@/lib/catalog-url";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

/**
 * Genre keys for «Хентай» / Hentai. These titles live in the normal catalog
 * like any other genre — there is no dedicated 18+ section anymore.
 */
const ADULT_GENRE_KEYS = new Set(["хентай", "hentai"]);

/** Canonical AniLibria / catalog genre label. */
export const ADULT_GENRE_LABEL = "Хентай";

export function isAdultGenreName(name: string | null | undefined): boolean {
  const key = String(name || "")
    .trim()
    .toLowerCase();
  return ADULT_GENRE_KEYS.has(key);
}

type GenreLike =
  | string
  | {
      name?: string | null;
      russian?: string | null;
    };

export function hasAdultGenre(genres: GenreLike[] | null | undefined): boolean {
  if (!genres?.length) return false;
  for (const g of genres) {
    if (typeof g === "string") {
      if (isAdultGenreName(g)) return true;
      continue;
    }
    if (isAdultGenreName(g.russian) || isAdultGenreName(g.name)) return true;
  }
  return false;
}

export function isAdultAnime(
  anime: Pick<ShikimoriAnime, "genres"> | null | undefined,
): boolean {
  return hasAdultGenre(anime?.genres);
}

export function isAdultReleaseCard(
  card: Pick<AnicliReleaseCard, "genres"> | null | undefined,
): boolean {
  return hasAdultGenre(card?.genres);
}

/** @deprecated Dedicated 18+ catalog removed — always false. */
export function canViewAdultContent(
  _user:
    | { isAdmin?: boolean; adultContent?: boolean | null }
    | null
    | undefined,
): boolean {
  return false;
}

/**
 * Pass-through: adult-genre titles stay in the regular catalog.
 * `allowAdult` kept for call-site compatibility; unused.
 */
export function filterAdultAnime<T extends Pick<ShikimoriAnime, "genres">>(
  items: T[],
  _allowAdult?: boolean,
): T[] {
  return items;
}

/** Pass-through: adult-genre cards stay in ongoing / search rails. */
export function filterAdultCards<T extends Pick<AnicliReleaseCard, "genres">>(
  cards: T[],
  _allowAdult?: boolean,
): T[] {
  return cards;
}

/** Pass-through: «Хентай» may appear as a normal catalog genre chip. */
export function filterAdultGenreMeta(
  genres: CatalogGenreMeta[],
  _allowAdult?: boolean,
): CatalogGenreMeta[] {
  return genres;
}
