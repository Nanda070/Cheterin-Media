import type { AnicliReleaseCard } from "@/lib/anicli/client";
import type { CatalogGenreMeta } from "@/lib/catalog-url";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

/**
 * AniLibria / Shikimori genre keys for 18+.
 * Public catalog never exposes this as a genre filter — adult titles live
 * under `/hentai` (AL hentai + optional hanime bridge), gated by canViewAdult.
 */
const ADULT_GENRE_KEYS = new Set(["хентай", "hentai"]);

/** Canonical AniLibria genre label used for `/hentai` AL queries. */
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

/**
 * Hide hentai from public genre chips / filter meta.
 * Always strips — adult catalog is only `/hentai`, never `/catalog?genre=…`.
 * `allowAdult` kept for call-site compatibility; unused.
 */
export function filterAdultGenreMeta(
  genres: CatalogGenreMeta[],
  _allowAdult?: boolean,
): CatalogGenreMeta[] {
  return genres.filter((g) => !isAdultGenreName(g.name));
}

export const ADULT_BLOCKED_MESSAGE =
  "Этот тайтл относится к категории 18+ и скрыт. Доступ включает администратор (флаг adultContent).";
