import Link from "next/link";
import { formatAnimeSeason } from "@/lib/anime/season-label";
import {
  animePoster,
  animeSlug,
  animeTitle,
  type ShikimoriAnime,
} from "@/lib/shikimori/types";
import { tvTitleHref } from "@/lib/tv/links";

import { posterSrc } from "@/lib/media";
function statusLabel(status?: string | null) {
  if (!status) return null;
  const s = status.toLowerCase();
  if (s.includes("ongoing") || s.includes("releasing"))
    return { text: "Онгоинг", className: "text-[var(--success)]" };
  if (s.includes("anons") || s.includes("not_yet") || s.includes("upcoming")) {
    return { text: "Анонс", className: "text-[var(--danger)]" };
  }
  if (s.includes("released") || s.includes("finished"))
    return { text: "Вышло", className: "" };
  return { text: status, className: "" };
}

export function TvAnimeCard({
  anime,
  slug,
}: {
  anime: ShikimoriAnime;
  /** Prefer navigable catalog slug when known. */
  slug?: string;
}) {
  const title = animeTitle(anime);
  const poster = animePoster(anime);
  const href = tvTitleHref(slug || animeSlug(anime));
  const st = statusLabel(anime.status);
  const season = formatAnimeSeason(anime.season);
  const ep = anime.episodesAired || anime.episodes;

  return (
    <Link
      href={href}
      role="listitem"
      data-tv-focus
      className="tv-card group block overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] outline-none transition-transform duration-150"
    >
      <div className="relative aspect-[2/3] overflow-hidden bg-[var(--background-second)]">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterSrc(poster)}
            alt={title}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center p-4 text-center text-sm text-[var(--muted)]">
            {title}
          </div>
        )}
        {anime.score ? (
          <div className="absolute right-2 top-2 rounded-md bg-black/75 px-2 py-1 text-sm font-bold">
            <span className="text-[var(--accent)]">★</span>{" "}
            {Number(anime.score).toFixed(1)}
          </div>
        ) : null}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 pt-10">
          <div className="flex flex-wrap gap-2 text-xs text-white/85">
            {ep && ep > 0 ? <span>{ep} эп</span> : null}
            {st ? <span className={st.className}>{st.text}</span> : null}
            {season ? <span>{season}</span> : null}
          </div>
        </div>
      </div>
      <div className="px-3 py-3">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-white">
          {title}
        </h3>
      </div>
    </Link>
  );
}
