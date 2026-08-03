import {
  checkAnicliHealth,
  episodeSourcesFromRelease,
  fetchAnicliRelease,
  fetchProviderLookup,
  parseCatalogSlug,
  proxiedHlsUrl,
  resolveEpisodeSources,
  anicliToAnime,
} from "@/lib/anicli/client";
import { animeTitle, animeYear, fetchAnimeById } from "@/lib/shikimori/client";

export type RoomHlsSource = {
  label: string;
  quality?: number;
  type?: string;
  provider?: string;
  hlsUrl: string;
  voiceLabel?: string | null;
  translation?: string | null;
  opening?: { start?: number | null; stop?: number | null } | null;
};

function toRoomSources(
  list: {
    label: string;
    quality?: number;
    type?: string;
    provider?: string;
    hlsUrl: string;
    voiceLabel?: string | null;
    translation?: string | null;
    opening?: { start?: number | null; stop?: number | null } | null;
  }[],
): RoomHlsSource[] {
  // Room sync needs native media — skip ad-laden iframes.
  return list
    .filter((s) => s.type !== "iframe" && Boolean(s.hlsUrl))
    .map((s) => ({
      label: s.label,
      quality: s.quality,
      type: s.type,
      provider: s.provider,
      hlsUrl: proxiedHlsUrl(s.hlsUrl),
      voiceLabel: s.voiceLabel,
      translation: s.translation,
      opening: s.opening,
    }));
}

export async function resolveRoomSources(params: {
  slug: string;
  title: string;
  episode: number;
}): Promise<{ sources: RoomHlsSource[]; bridgeOk: boolean }> {
  const bridgeOk = await checkAnicliHealth();
  const parsed = parseCatalogSlug(params.slug);

  if (!parsed) return { sources: [], bridgeOk };

  if (parsed.source === "anilibria") {
    const detail = await fetchAnicliRelease(parsed.id);
    if (!detail?.release) return { sources: [], bridgeOk };
    let sources = toRoomSources(episodeSourcesFromRelease(detail, params.episode));
    if (!sources.length && bridgeOk) {
      const resolved = await resolveEpisodeSources({
        title: detail.release.title || params.title,
        titleEn: detail.release.title_en,
        episode: params.episode,
        anilibriaId: parsed.id,
      });
      sources = toRoomSources(resolved.sources || []);
    }
    return { sources, bridgeOk };
  }

  if (
    parsed.source === "animevost" ||
    parsed.source === "kodik" ||
    parsed.source === "alloha" ||
    parsed.source === "collaps"
  ) {
    const card = await fetchProviderLookup(parsed.source, parsed.id, parsed.titleHint);
    const title = card?.title || params.title;
    const titleEn = card?.title_en;
    const anime = card ? anicliToAnime(card) : null;
    const resolved = await resolveEpisodeSources({
      title,
      titleEn,
      episode: params.episode,
      shikimoriId: card?.shikimori_id || undefined,
      kind: anime?.kind || undefined,
      year: card?.year ?? undefined,
    });
    return { sources: toRoomSources(resolved.sources || []), bridgeOk };
  }

  const anime = await fetchAnimeById(parsed.id);
  const title = anime ? animeTitle(anime) : params.title;
  const resolved = await resolveEpisodeSources({
    title,
    titleEn: anime?.name,
    episode: params.episode,
    shikimoriId: parsed.id,
    kind: anime?.kind || undefined,
    year: anime ? animeYear(anime) : undefined,
  });

  return { sources: toRoomSources(resolved.sources || []), bridgeOk };
}
