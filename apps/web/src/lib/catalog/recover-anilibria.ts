import {
  anicliToAnime,
  fetchProviderLookup,
} from "@/lib/anicli/client";
import {
  animeSlug,
  animeTitle,
  softFetchAnimeByTitles,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

/**
 * AniLibria release ids can disappear (delisted / renumbered) while old
 * `-alNNNN` catalog URLs remain. Recover a playable canonical slug via
 * Shikimori title match, preferring Kodik lookup by shiki id.
 */
export async function recoverCanonicalSlugFromDeadAnilibria(opts: {
  titleHint?: string | null;
}): Promise<{
  slug: string;
  shiki: ShikimoriAnime;
} | null> {
  const hint = opts.titleHint?.trim();
  if (!hint) return null;

  const shiki = await softFetchAnimeByTitles([hint]);
  if (!shiki?.id || !/^\d+$/.test(String(shiki.id))) return null;

  const card = await fetchProviderLookup(
    "kodik",
    String(shiki.id),
    animeTitle(shiki) || shiki.name,
  );
  if (card) {
    return { slug: animeSlug(anicliToAnime(card)), shiki };
  }
  return { slug: animeSlug(shiki), shiki };
}
