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
  id: "2026-09-03-admin-ui",
  title: "Что нового",
  publishedAt: "2026-09-03",
  items: [
    "Плеер умнее: failover, пропуск ED, data saver и без «призрачных» серий на онгоингах",
    "Комнаты live, Telegram с тихими часами, экспорт/удаление аккаунта — подробности в Devblog",
    "Обновили интерфейс кабинета и админки: единая навигация и более понятные действия",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
