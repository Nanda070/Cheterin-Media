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
 * Whether a watch URL episode is in-range for this release.
 *
 * Source of truth is provider episode lists when present. Shikimori aired must
 * not unlock ghost episodes our players do not have, and must not block a
 * provider episode that already has streams.
 */
export function episodeWithinShikimoriBounds(opts: {
  shikimoriAired: number;
  episode: number;
  isOngoing: boolean;
  availableOrdinals?: number[];
  /** Shikimori `episodes` (completed total) — used when aired is stale. */
  shikimoriTotal?: number | null;
  /** Last episode any provider can play (bridge `episodes_playable` / span store). */
  providerPlayable?: number | null;
}): boolean {
  const aired = Number(opts.shikimoriAired) || 0;
  const shikiTotal = Number(opts.shikimoriTotal) || 0;
  if (opts.episode <= 0) return false;
  // Kodik may already carry episodes the primary list lacks (Edgerunners 2:
  // AniLibria 1–2, Kodik 1–10) — those URLs must not 404.
  const playable = Number(opts.providerPlayable) || 0;
  if (playable > 0 && opts.episode <= playable) return true;

  const ordinals =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  if (ordinals.length) {
    const maxOrd = Math.max(...ordinals);
    if (opts.episode <= maxOrd || ordinals.includes(opts.episode)) return true;
    // AniLibria short pack for a long-runner (One Piece: 12 listed, ~1180 aired):
    // do not 404 high episode URLs — Kodik still has streams.
    if (
      shouldEnrichEpisodeCeilingFromSecondaries({
        providerOrdinalMax: maxOrd,
        shikimoriAired: aired,
        shikimoriTotal: shikiTotal,
      })
    ) {
      const shikiCeiling = Math.max(aired, shikiTotal);
      if (shikiCeiling > 0) return opts.episode <= shikiCeiling;
      return opts.isOngoing;
    }
    return false;
  }

  if (!opts.isOngoing) {
    // Completed title without a provider list: prefer Shikimori total / stale
    // aired only as a soft upper bound (Shippuuden aired=58, episodes=500).
    if (shikiTotal > 0 && opts.episode <= shikiTotal) return true;
    if (aired > 0 && opts.episode <= aired) return true;
    // Fail-open until resolve supplies ordinals.
    return true;
  }

  // Ongoing, no provider ordinals yet: fail-open (selector still waits on
  // playable/declared). Do not treat Shikimori aired as unlock permission.
  return true;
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
 * True when a primary provider list looks like a short pack for a long-runner
 * (e.g. AniLibria One Piece with 12 eps while Shikimori/Kodik know ~1000+).
 * Callers must still confirm a secondary *provider* total before raising the
 * selector — Shikimori aired alone must not unlock ghost episodes.
 */
export function shouldEnrichEpisodeCeilingFromSecondaries(opts: {
  providerOrdinalMax: number;
  shikimoriAired?: number | null;
  shikimoriTotal?: number | null;
}): boolean {
  const providerMax = Math.max(0, Number(opts.providerOrdinalMax) || 0);
  if (providerMax <= 0 || providerMax > 48) return false;
  const shiki = Math.max(
    Number(opts.shikimoriAired) || 0,
    Number(opts.shikimoriTotal) || 0,
  );
  return shiki > providerMax + 50;
}

/**
 * Episode count for the watch/anime selector.
 *
 * Product rule: ceiling = max episode that exists in OUR players (provider
 * ordinal lists / provider-declared last episode / currently playable URL ep).
 * Never inflate with Shikimori `episodesAired` or aired+1 when streams are missing.
 * Never floor to the URL episode alone when providers already list more.
 */
export function selectableEpisodesTotal(opts: {
  /** Ignored for ceiling (kept for call-site compat). */
  shikimoriAired?: number | null;
  /** Shikimori `episodes` — released fallback only when providers gave nothing. */
  shikimoriTotal?: number | null;
  isOngoing?: boolean;
  /** Provider-reported last episode (AniLibria/Kodik), not Shikimori. */
  declared?: number | null;
  availableOrdinals?: number[];
  /**
   * Last episode any provider can play — bridge `episodes_playable` or the
   * per-title span store. Always counts: a short primary list (AniLibria 2)
   * must not hide what Kodik already plays (10).
   */
  providerPlayable?: number | null;
  playable: boolean;
  requestedEpisode: number;
}) {
  const available =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  const maxFromList = available.length ? Math.max(...available) : 0;
  const playableBump = opts.playable ? opts.requestedEpisode : 0;
  const providerPlayable = Number(opts.providerPlayable) || 0;
  const declared = Number(opts.declared) || 0;

  // Provider lists / playable spans win. Declared fills in only when neither
  // is in hand yet (it may be AniLibria's planned season size).
  let total = Math.max(maxFromList, playableBump, providerPlayable);
  if (!maxFromList && !providerPlayable && declared > 0) {
    total = Math.max(total, declared);
  }

  if (opts.isOngoing) return total;

  // Released: provider list/declared first; Shikimori completed size only if
  // providers gave no signal (catalog soft-load). Never use stale aired here.
  if (maxFromList || providerPlayable || declared > 0 || playableBump > 0) {
    return Math.max(total, honestEpisodesTotal(opts));
  }
  const shikiTotal = Number(opts.shikimoriTotal) || 0;
  return Math.max(total, shikiTotal);
}

/**
 * Client/SSR merge after /api/watch/resolve.
 * Provider ordinals are authoritative; previous SSR total is only a provisional
 * floor until ordinals arrive (never keep a Shikimori-inflated previous above
 * the provider max).
 */
export function mergeSelectableEpisodesTotal(opts: {
  previous: number;
  /** @deprecated Ignored — Shikimori aired is not a selector ceiling. */
  episodeLimit?: number | null;
  availableOrdinals?: number[];
  declared?: number | null;
  /** Bridge `episodes_playable` — when present, `declared` is ignored. */
  providerPlayable?: number | null;
  playable: boolean;
  requestedEpisode: number;
  isOngoing?: boolean;
}): number {
  const prev = Math.max(0, Number(opts.previous) || 0);
  const available =
    opts.availableOrdinals?.filter((n) => Number.isFinite(n) && n > 0) || [];
  const providerPlayable = Number(opts.providerPlayable) || 0;
  const computed = selectableEpisodesTotal({
    isOngoing: opts.isOngoing,
    // Bridge `episodes_total` folds in AniLibria's planned size (Edgerunners 2:
    // 12 planned vs 10 playable) — trust the playable span when we have it.
    declared: providerPlayable > 0 ? null : opts.declared,
    availableOrdinals: available,
    providerPlayable,
    playable: opts.playable,
    requestedEpisode: opts.requestedEpisode,
  });

  if (available.length) {
    // Provider list is source of truth — drop any inflated previous.
    return computed;
  }
  // No ordinals yet: keep the better of SSR provisional vs playable/declared.
  return Math.max(computed, prev);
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
