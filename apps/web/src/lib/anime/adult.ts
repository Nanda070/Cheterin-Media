import type { AnicliReleaseCard } from "@/lib/anicli/client";
import type { CatalogGenreMeta } from "@/lib/catalog-url";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

/**
 * AniLibria / Shikimori genre keys for 18+.
 * Separate from the hanime-api catalog (`/hentai`) — both use the same
 * `adultContent` / `canViewAdult` gate; do not weaken either path.
 */
const ADULT_GENRE_KEYS = new Set(["хентай", "hentai"]);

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

export function canViewAdultContent(
  user:
    | { isAdmin?: boolean; adultContent?: boolean | null }
    | null
    | undefined,
): boolean {
  if (!user) return false;
  return Boolean(user.isAdmin || user.adultContent);
}

/** Drop hentai titles when the viewer cannot see adult content. */
export function filterAdultAnime<T extends Pick<ShikimoriAnime, "genres">>(
  items: T[],
  allowAdult: boolean,
): T[] {
  if (allowAdult) return items;
  return items.filter((item) => !isAdultAnime(item));
}

export function filterAdultCards<T extends Pick<AnicliReleaseCard, "genres">>(
  cards: T[],
  allowAdult: boolean,
): T[] {
  if (allowAdult) return cards;
  return cards.filter((card) => !isAdultReleaseCard(card));
}

/** Hide hentai from genre chips / filter meta. */
export function filterAdultGenreMeta(
  genres: CatalogGenreMeta[],
  allowAdult: boolean,
): CatalogGenreMeta[] {
  if (allowAdult) return genres;
  return genres.filter((g) => !isAdultGenreName(g.name));
}

export const ADULT_BLOCKED_MESSAGE =
  "Этот тайтл относится к категории 18+ и скрыт. Доступ включает администратор (флаг adultContent).";
