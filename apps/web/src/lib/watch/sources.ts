import {
  proxiedHlsUrl,
  type AnicliSource,
  type StreamProvider,
} from "@/lib/anicli/client";

const PROVIDER_ORDER: StreamProvider[] = [
  "anilibria",
  "kodik",
  "collaps",
  "alloha",
];

export type WatchSource = {
  provider: StreamProvider;
  label: string;
  quality?: number;
  type?: string;
  hlsUrl: string;
  /** Dub / voice team (озвучка). */
  voiceLabel?: string | null;
  translation?: string | null;
  opening?: { start?: number | null; stop?: number | null } | null;
  ending?: { start?: number | null; stop?: number | null } | null;
};

export type WatchResolveQuery = {
  title: string;
  titleEn?: string | null;
  episode: number;
  shikimoriId?: string | number | null;
  /** Strict AniLibria release id when known from catalog slug. */
  anilibriaId?: string | number | null;
  /** SSR already has AniLibria streams — client enrich should skip AL search. */
  skipAnilibria?: boolean;
  /** Shikimori kind (tv/movie/ova) — bridge rejects franchise film↔TV swaps. */
  kind?: string | null;
  /** Premiere year — disambiguates Rebuild / remakes. */
  year?: number | null;
};

export function toWatchSources(list: AnicliSource[]): WatchSource[] {
  return list.map((s) => ({
    provider: s.provider,
    label: s.label,
    quality: s.quality,
    type: s.type,
    // Iframe embeds must stay absolute — HLS/MP4 go through same-origin proxy.
    hlsUrl: s.type === "iframe" ? s.hlsUrl : proxiedHlsUrl(s.hlsUrl),
    voiceLabel: s.voiceLabel,
    translation: s.translation,
    opening: s.opening,
    ending: s.ending,
  }));
}

/**
 * Shikimori `episodesAired` can lag behind provider counts on ongoing titles.
 * Allow the requested episode when the catalog already exposes it.
 */
export function episodeWithinShikimoriBounds(opts: {
  shikimoriAired: number;
  episode: number;
  isOngoing: boolean;
  declared?: number | null;
  availableOrdinals?: number[];
}): boolean {
  const aired = Number(opts.shikimoriAired) || 0;
  if (aired <= 0 || opts.episode <= aired) return true;
  if (!opts.isOngoing) return false;
  const ordinals =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  if (ordinals.includes(opts.episode)) return true;
  const declared = Number(opts.declared) || 0;
  return declared >= opts.episode;
}

export function honestEpisodesTotal(opts: {
  declared?: number | null;
  availableOrdinals?: number[];
  playable: boolean;
  requestedEpisode: number;
}) {
  const fromList = opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  const maxFromList = fromList.length ? Math.max(...fromList) : 0;
  let total = Math.max(opts.declared || 0, maxFromList, fromList.length);
  // Only pad with the URL episode when playback actually resolved — avoids fake "1 / 1".
  if (opts.playable) total = Math.max(total, opts.requestedEpisode);
  return total;
}

/**
 * Episode count that is safe to expose in navigation.
 *
 * A provider's `episodes_total` may be a planned season size. Shikimori's
 * `episodesAired`, when present, is the authoritative upper bound. Without
 * that bound, ongoing releases use their concrete episode list only; this
 * prevents creating links to unpublished episodes.
 */
export function selectableEpisodesTotal(opts: {
  shikimoriAired?: number | null;
  isOngoing?: boolean;
  declared?: number | null;
  availableOrdinals?: number[];
  playable: boolean;
  requestedEpisode: number;
}) {
  const aired = Number(opts.shikimoriAired) || 0;
  const available =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  const maxAvailable = available.length ? Math.max(...available) : 0;
  const declared = Number(opts.declared) || 0;
  const providerMax = Math.max(
    maxAvailable,
    declared,
    opts.playable ? opts.requestedEpisode : 0,
  );

  if (opts.isOngoing) {
    if (aired > 0 && providerMax > aired) return providerMax;
    if (aired > 0) return aired;
    return providerMax;
  }

  if (aired > 0) return aired;

  return honestEpisodesTotal(opts);
}

function sourceKey(s: WatchSource) {
  const voice = (s.voiceLabel || s.translation || "").trim();
  return `${s.provider}|${s.type || ""}|${s.quality ?? ""}|${voice}|${s.hlsUrl}`;
}

function providerRank(p: StreamProvider) {
  const i = PROVIDER_ORDER.indexOf(p);
  return i >= 0 ? i : 99;
}

/** Merge progressive client resolve into SSR sources without dropping the active stream. */
export function mergeWatchSources(
  current: WatchSource[],
  incoming: WatchSource[],
): WatchSource[] {
  if (!incoming.length) return current;
  // If SSR already resolved AniLibria by id, drop fuzzy AL hits from enrich —
  // they can be a different title (e.g. Helluva Boss for «Адский рай»).
  const hasAl = current.some((s) => s.provider === "anilibria");
  const safeIncoming = hasAl
    ? incoming.filter((s) => s.provider !== "anilibria")
    : incoming;
  if (!safeIncoming.length) return current;
  const map = new Map<string, WatchSource>();
  for (const s of current) map.set(sourceKey(s), s);
  for (const s of safeIncoming) {
    const k = sourceKey(s);
    if (!map.has(k)) map.set(k, s);
  }
  return Array.from(map.values()).sort((a, b) => {
    const pr = providerRank(a.provider) - providerRank(b.provider);
    if (pr !== 0) return pr;
    const av = (a.voiceLabel || a.translation || "").localeCompare(
      b.voiceLabel || b.translation || "",
    );
    if (av !== 0) return av;
    return (b.quality || 0) - (a.quality || 0);
  });
}

export function sameWatchSource(a: WatchSource | null | undefined, b: WatchSource | null | undefined) {
  if (!a || !b) return false;
  return sourceKey(a) === sourceKey(b);
}

/** Bound a resolve so SSR can return first sources without waiting forever. */
export async function resolveWithTimeout<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
