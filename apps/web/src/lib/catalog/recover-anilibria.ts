import {
  anicliToAnime,
  fetchProviderLookup,
  fetchUnifiedSearch,
  type AnicliReleaseCard,
} from "@/lib/anicli/client";
import {
  animeSlug,
  animeTitle,
  fetchAnimeById,
  softFetchAnimeByTitles,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreCardTitle(card: AnicliReleaseCard, needle: string): number {
  const keys = [card.title_en, card.title]
    .filter(Boolean)
    .map((v) => normalizeTitleKey(String(v)));
  let rank = 0;
  for (const key of keys) {
    if (key === needle) rank = Math.max(rank, 3);
    else if (
      key.includes(needle) ||
      (needle.includes(key) && key.length >= Math.max(6, needle.length * 0.55))
    ) {
      rank = Math.max(rank, 2);
    }
  }
  return rank;
}

function stubShikiFromCard(
  card: AnicliReleaseCard,
  hint: string,
): ShikimoriAnime {
  const sid =
    card.shikimori_id != null && /^\d+$/.test(String(card.shikimori_id))
      ? String(card.shikimori_id)
      : String(card.id).replace(/^(al|av|kd|ah|cl)/i, "");
  return {
    id: sid,
    name: card.title_en || card.title || hint,
    russian: card.title || card.title_en || null,
    status: card.is_ongoing ? "ongoing" : "released",
    episodes: card.episodes_total ?? null,
    // Kodik last_episode / episodes_total for ongoings is usually aired count.
    episodesAired: card.episodes_total ?? null,
  };
}

/**
 * AniLibria release ids can disappear (delisted / renumbered) while old
 * `-alNNNN` catalog URLs remain. Recover a playable canonical slug via local
 * unified search (preferred) or Shikimori title match → Kodik.
 */
export async function recoverCanonicalSlugFromDeadAnilibria(opts: {
  titleHint?: string | null;
}): Promise<{
  slug: string;
  shiki: ShikimoriAnime;
} | null> {
  const hint = opts.titleHint?.trim();
  if (!hint) return null;
  const needle = normalizeTitleKey(hint);

  // Local bridge search — fast, no Shikimori dependency.
  const unified = await fetchUnifiedSearch(hint, 8);
  const ranked = unified
    .map((card) => ({ card, rank: scoreCardTitle(card, needle) }))
    .filter((row) => row.rank >= 2)
    .sort((a, b) => b.rank - a.rank);
  const best = ranked[0]?.card;
  if (best) {
    const sid =
      best.shikimori_id != null && /^\d+$/.test(String(best.shikimori_id))
        ? String(best.shikimori_id)
        : null;
    const shiki =
      (sid ? await fetchAnimeById(sid).catch(() => null) : null) ||
      stubShikiFromCard(best, hint);
    return { slug: animeSlug(anicliToAnime(best)), shiki };
  }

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
