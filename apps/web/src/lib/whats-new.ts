/**
 * «Что нового» — one-time banner content.
 *
 * On each deploy: bump `id` and replace `items` with user-facing Russian bullets.
 * localStorage key is scoped to `id`, so a new deploy shows the modal again.
 */
export type WhatsNewRelease = {
  /** Bump this string whenever you ship a new update notice. */
  id: string;
  /** Dialog title; defaults to «Что нового» in the UI if omitted. */
  title?: string;
  /** Optional ISO date shown under the title. */
  publishedAt?: string;
  /** Short Russian bullets (keep 6–10). */
  items: string[];
};

export const WHATS_NEW: WhatsNewRelease = {
  id: "2026-08-10b",
  title: "Что нового",
  publishedAt: "2026-08-10",
  items: [
    "Картинка в картинке и скорость 0.5×…2× — сохраняются в настройках плеера",
    "Субтитры: вкл/выкл, выбор дорожки и размер шрифта",
    "Chromecast / AirPlay — кнопка трансляции (где поддерживается)",
    "Скачать серию офлайн — только в установленном PWA на телефоне",
    "Горячие клавиши и справка по «?»",
    "История просмотров во вкладке списков",
    "Полка «Франшиза / сезоны» и трейлер на странице тайтла",
    "Кнопка «Другой источник» при ошибке потока",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
