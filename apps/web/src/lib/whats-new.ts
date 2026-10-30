/**
 * «Что нового» — one-time banner content.
 *
 * On each deploy: bump `id` and replace `items` with short user-facing Russian lines.
 * localStorage key is scoped to `id`, so a new deploy shows the modal again.
 */
export type WhatsNewRelease = {
  /** Bump this string whenever you ship a new update notice. */
  id: string;
  /** Dialog title; defaults to «Что нового» in the UI if omitted. */
  title?: string;
  /** Optional ISO date shown under the title. */
  publishedAt?: string;
  /** Short Russian lines (keep to ~2). */
  items: string[];
};

export const WHATS_NEW: WhatsNewRelease = {
  id: "2026-10-30-watch-party-sync",
  title: "Что нового · Совместный просмотр",
  publishedAt: "2026-10-30",
  items: [
    "В комнатах видео у всех идёт вровень с хостом — даже если зашёл позже или сменил качество",
    "Drop Night: таймер в вашем часовом поясе и честное лобби без подмены ников",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
