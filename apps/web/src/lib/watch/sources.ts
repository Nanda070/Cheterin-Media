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
  confidence?: number | null;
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
    confidence:
      typeof s.confidence === "number"
        ? s.confidence
        : s.provider === "anilibria"
          ? 0.9
          : s.provider === "kodik"
            ? 0.62
            : 0.7,
  }));
}

/**
 * Shikimori `episodesAired` can lag behind a provider that already listed the
 * file. Allow that episode only when this release actually has it — never
 * because a provider advertised a planned season size (14 / 25 / 12).
 *
 * For *released* titles, `episodesAired` is sometimes stale (Naruto Shippuuden
 * REST: aired=58 while episodes=500). Do not hard-block those episodes.
 */
export function episodeWithinShikimoriBounds(opts: {
  shikimoriAired: number;
  episode: number;
  isOngoing: boolean;
  availableOrdinals?: number[];
  /** Shikimori `episodes` (completed total) — used when aired is stale. */
  shikimoriTotal?: number | null;
}): boolean {
  const aired = Number(opts.shikimoriAired) || 0;
  const shikiTotal = Number(opts.shikimoriTotal) || 0;
  if (opts.episode <= 0) return false;
  if (aired > 0) {
    if (opts.episode <= aired) return true;
    if (!opts.isOngoing) {
      // Completed title: prefer Shikimori total / concrete release ordinals over
      // a stale aired counter.
      if (shikiTotal > 0 && opts.episode <= shikiTotal) return true;
      const ordinals =
        opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
      if (!ordinals.length) return true;
      const maxOrd = Math.max(...ordinals);
      return opts.episode <= maxOrd || ordinals.includes(opts.episode);
    }
    // Shikimori can lag one episode. Never trust a provider list of planned
    // ordinals (ghost 10–12 when aired is 9) — only the immediate next episode.
    if (opts.episode !== aired + 1) return false;
    const ordinals =
      opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
    return ordinals.includes(opts.episode);
  }
  // No Shikimori aired count: still refuse episodes beyond what the provider
  // actually listed for this release (avoids planned cour ghosts).
  if (!opts.isOngoing) return true;
  const ordinals =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  if (!ordinals.length) return opts.episode === 1;
  return ordinals.includes(opts.episode);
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
 * `episodes_total` from Kodik/Alloha is often the planned cour size, not what
 * has aired. Inflating the selector with that number creates ghost episodes
 * that resolve to a different season of the franchise.
 *
 * For *ongoings*, prefer Shikimori `episodesAired` as the selector ceiling.
 * For *released* titles, do not let a stale `episodesAired` (e.g. Shippuuden
 * REST still reports 58) truncate below the provider list or Shikimori's
 * completed `episodes` total — the anime page was showing 58 while the
 * player (often without that Shikimori bound) already had the full release.
 */
export function selectableEpisodesTotal(opts: {
  shikimoriAired?: number | null;
  /** Shikimori `episodes` — completed series size when status is released. */
  shikimoriTotal?: number | null;
  isOngoing?: boolean;
  declared?: number | null;
  availableOrdinals?: number[];
  playable: boolean;
  requestedEpisode: number;
}) {
  const aired = Number(opts.shikimoriAired) || 0;
  const shikiTotal = Number(opts.shikimoriTotal) || 0;
  const available =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  const playableBump = opts.playable ? opts.requestedEpisode : 0;

  // Ongoing only: aired is the selector ceiling (ghost-episode fix).
  // Provider lists often include planned ordinals (MT S3: aired 9, list 10–12)
  // — never trust the whole list. Allow only the immediate next episode when
  // the release actually listed it (or the current URL already plays it).
  if (opts.isOngoing && aired > 0) {
    const hasNext =
      available.includes(aired + 1) || playableBump === aired + 1;
    const ceiling = hasNext ? aired + 1 : aired;
    const bump =
      playableBump === aired + 1
        ? playableBump
        : Math.min(playableBump, ceiling);
    // Never floor to the URL episode alone when Shikimori/provider already
    // prove a higher ceiling (dead-primary SSR used to pass currentEp only).
    return Math.max(ceiling, bump);
  }

  const maxAvailable = available.length ? Math.max(...available) : 0;
  const proven = Math.max(maxAvailable, playableBump);
  if (opts.isOngoing) return proven;

  // Released: provider list + declared total + Shikimori completed size.
  // Ignore stale aired as an exclusive ceiling (Shippuuden: aired 58, eps 500).
  return Math.max(honestEpisodesTotal(opts), shikiTotal, playableBump);
}

/**
 * Client/SSR merge for the episode selector after /api/watch/resolve.
 * Prefer provider ordinals + Shikimori aired over an under-reported SSR total
 * (e.g. dead AniLibria fallback that only knew the URL episode).
 */
export function mergeSelectableEpisodesTotal(opts: {
  previous: number;
  episodeLimit?: number | null;
  availableOrdinals?: number[];
  /** Provider planned size — used only for released titles. */
  declared?: number | null;
  playable: boolean;
  requestedEpisode: number;
}): number {
  const limit = Number(opts.episodeLimit) || 0;
  const ongoing = limit > 0;
  const prev = Math.max(0, Number(opts.previous) || 0);
  const computed = selectableEpisodesTotal({
    shikimoriAired: ongoing ? limit : null,
    isOngoing: ongoing,
    // Keep prior UI total as a floor via declared only when not ongoing
    // (ongoing ignores declared and uses aired + proven next).
    declared: ongoing ? null : Math.max(prev, opts.declared || 0),
    availableOrdinals: opts.availableOrdinals,
    playable: opts.playable,
    requestedEpisode: opts.requestedEpisode,
  });
  if (!ongoing) return Math.max(computed, prev);

  // Preserve SSR-proven aired+1 when resolve ordinals are not in hand yet;
  // never keep a previous value above aired+1 (planned-cour ghosts).
  const allowNext =
    computed >= limit + 1 ||
    prev === limit + 1 ||
    (opts.availableOrdinals || []).includes(limit + 1) ||
    (opts.playable && opts.requestedEpisode === limit + 1);
  const cap = allowNext ? limit + 1 : limit;
  return Math.min(Math.max(computed, prev), cap);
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
