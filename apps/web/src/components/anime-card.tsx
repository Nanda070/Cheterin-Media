import Link from "next/link";
import { formatAnimeSeason } from "@/lib/anime/season-label";
import {
  animePoster,
  animeSlug,
  animeTitle,
  type ShikimoriAnime,
} from "@/lib/shikimori/types";
import { posterSrc } from "@/lib/media";
function statusLabel(status?: string | null) {
  if (!status) return null;
  const s = status.toLowerCase();
  if (s.includes("ongoing") || s.includes("releasing")) return { text: "Онгоинг", className: "text-[var(--success)]" };
  if (s.includes("anons") || s.includes("not_yet") || s.includes("upcoming")) {
    return { text: "Анонс", className: "text-[var(--danger)]" };
  }
  if (s.includes("released") || s.includes("finished")) return { text: "Вышло", className: "" };
  return { text: status, className: "" };
}

const PROVIDER_SHORT: Record<string, string> = {
  anilibria: "AL",
  animevost: "AV",
  kodik: "KD",
  alloha: "AH",
  collaps: "CL",
};

export function AnimeCard({
  anime,
  rank,
  seasonBadge,
}: {
  anime: ShikimoriAnime;
  rank?: number;
  seasonBadge?: string | null;
}) {
  const title = animeTitle(anime);
  // Keep API poster size — preferFullSizePoster forces heavy assets on grid paint.
  const poster = animePoster(anime);
  const slug = animeSlug(anime);
  const st = statusLabel(anime.status);
  const extraProviders = (anime.providers || []).filter((p) => p !== "anilibria");

  return (
    <Link href={`/anime/${slug}`} className="anime-card group">
      <div className="anime-card-poster-wrapper">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={posterSrc(poster)} alt={title} className="anime-card-poster" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--card)] p-3 text-center text-xs text-[var(--muted)]">
            {title}
          </div>
        )}
        {seasonBadge ? (
          <div className="pointer-events-none absolute left-2 top-2 z-[2] rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
            {seasonBadge}
          </div>
        ) : null}
        {rank != null ? (
          <div className="anime-card-score" aria-label={`Место ${rank}`}>
            #{rank}
          </div>
        ) : anime.score ? (
          <div className="anime-card-score">
            <span className="text-[var(--accent)]">★</span>
            {Number(anime.score).toFixed(1)}
          </div>
        ) : null}
        {extraProviders.length ? (
          <div className="pointer-events-none absolute bottom-2 left-2 z-[2] flex gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            {extraProviders.slice(0, 3).map((p) => (
              <span
                key={p}
                className="rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/80"
                title={p}
              >
                {PROVIDER_SHORT[p] || p.slice(0, 2).toUpperCase()}
              </span>
            ))}
          </div>
        ) : null}
        <div className="anime-card-overlay">
          <div className="anime-card-info">
            {[
              (() => {
                const ep = anime.episodesAired || anime.episodes;
                return ep && ep > 0 ? (
                  <span key="ep" className="anime-card-info-item">
                    {ep} эп
                  </span>
                ) : null;
              })(),
              st ? (
                <span key="status" className={`anime-card-info-item ${st.className}`}>
                  {st.text}
                </span>
              ) : null,
              (() => {
                const seasonLabel = formatAnimeSeason(anime.season);
                return seasonLabel ? (
                  <span key="season" className="anime-card-info-item">
                    {seasonLabel}
                  </span>
                ) : null;
              })(),
            ]
              .filter(Boolean)
              .flatMap((node, i) => (i === 0 ? [node] : [" · ", node]))}
          </div>
        </div>
      </div>
      <p className="anime-card-title">{title}</p>
    </Link>
  );
}
