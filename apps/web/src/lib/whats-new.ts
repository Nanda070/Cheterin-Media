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
  id: "2026-09-11-franchise-cours",
  title: "Что нового · 11.09",
  publishedAt: "2026-09-11",
  items: [
    "Блок «Франшиза / сезоны»: части сезонов (часть 2 / Part 2) больше не пропадают у любых тайтлов",
    "Короткие TV-сезоны (~10–13 серий) остаются в карусели; дедуп не склеивает разные части",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
