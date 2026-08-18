export type HanimeStreamLike = {
  width?: number;
  height?: number;
  size_mbs?: number | null;
  url: string;
  kind?: "mp4" | "hls";
};

/** One stream per height — keeps distinct 720 vs 1080, drops duplicate mirrors. */
export function dedupeHanimeStreams<T extends HanimeStreamLike>(streams: T[]): T[] {
  const playable = streams.filter((s) => s.url);
  if (!playable.length) return [];

  const byHeight = new Map<number, T>();
  let unknownIdx = 0;
  for (const s of playable) {
    const h = s.height && s.height > 0 ? s.height : 0;
    const key = h > 0 ? h : -(++unknownIdx);
    const prev = byHeight.get(key);
    if (!prev) {
      byHeight.set(key, s);
      continue;
    }
    if ((s.url?.length || 9999) < (prev.url?.length || 9999)) {
      byHeight.set(key, s);
    }
  }

  return [...byHeight.values()].sort(
    (a, b) => (b.height || 0) - (a.height || 0),
  );
}

export function pickBestHanimeStream<T extends HanimeStreamLike>(
  streams: T[],
): T | null {
  const playable = dedupeHanimeStreams(streams);
  if (!playable.length) return null;
  return playable[0];
}
