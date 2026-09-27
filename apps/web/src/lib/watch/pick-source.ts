import type { StreamProvider } from "@/lib/anicli/client";
import { getPlayerProvider, getPlayerQuality, getPlayerVoice } from "@/lib/player/prefs";
import type { WatchSource } from "@/lib/watch/sources";

export const DEFAULT_WATCH_PROVIDER_ORDER: StreamProvider[] = [
  "anilibria",
  "kodik",
  "collaps",
  "alloha",
];

export function isIframe(source: WatchSource) {
  return source.type === "iframe";
}

export function voiceOf(s: WatchSource): string {
  return (s.voiceLabel || s.translation || "").trim();
}

function providerRank(
  p: StreamProvider,
  order: StreamProvider[] = DEFAULT_WATCH_PROVIDER_ORDER,
) {
  const i = order.indexOf(p);
  return i >= 0 ? i : 99;
}

export function pickBestInPool(
  pool: { s: WatchSource; i: number }[],
  preferQuality?: number | null,
) {
  if (!pool.length) return 0;
  const native = pool.filter(({ s }) => !isIframe(s));
  const use = native.length ? native : pool;
  const preferred = preferQuality ?? getPlayerQuality();
  if (preferred) {
    const hit = use.find(({ s }) => s.quality === preferred);
    if (hit) return hit.i;
    const near = use.find(
      ({ s }) =>
        typeof s.quality === "number" &&
        s.quality > 0 &&
        Math.abs(s.quality - preferred) <= 24,
    );
    if (near) return near.i;
  }
  const ranked = [...use].sort((a, b) => (b.s.quality || 0) - (a.s.quality || 0));
  return ranked[0]?.i ?? pool[0].i;
}

export type PickSourceOptions = {
  /** TV: any native HLS/MP4 wins over any iframe, regardless of saved iframe-only provider. */
  preferNative?: boolean;
};

export function pickDefaultSource(
  sources: WatchSource[],
  order: StreamProvider[] = DEFAULT_WATCH_PROVIDER_ORDER,
  options?: PickSourceOptions,
) {
  if (!sources.length) return 0;

  const preferNative = Boolean(options?.preferNative);
  let indexed = sources.map((s, i) => ({ s, i }));

  if (preferNative) {
    const natives = indexed.filter(({ s }) => !isIframe(s));
    if (natives.length) indexed = natives;
  }

  const savedProvider = getPlayerProvider();
  const savedVoice = getPlayerVoice();

  let pool: { s: WatchSource; i: number }[];
  const savedHits = savedProvider ? indexed.filter(({ s }) => s.provider === savedProvider) : [];
  const savedOnlyIframe = savedHits.length > 0 && savedHits.every(({ s }) => isIframe(s));
  const betterNonIframe =
    !preferNative &&
    savedOnlyIframe &&
    indexed.some(
      ({ s }) =>
        !isIframe(s) &&
        providerRank(s.provider, order) < providerRank(savedProvider!, order),
    );
  if (savedProvider && savedHits.length > 0 && !betterNonIframe) {
    pool = savedHits;
  } else {
    const ranked = [...indexed].sort((a, b) => {
      const pr = providerRank(a.s.provider, order) - providerRank(b.s.provider, order);
      if (pr !== 0) return pr;
      const an = isIframe(a.s) ? 1 : 0;
      const bn = isIframe(b.s) ? 1 : 0;
      if (an !== bn) return an - bn;
      return 0;
    });
    const topProvider = ranked[0].s.provider;
    pool = ranked.filter(({ s }) => s.provider === topProvider);
  }

  if (savedVoice) {
    const withVoice = pool.filter(({ s }) => voiceOf(s) === savedVoice);
    if (withVoice.length) return pickBestInPool(withVoice);
  }

  return pickBestInPool(pool);
}
