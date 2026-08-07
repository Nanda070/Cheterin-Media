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
  id: "2026-08-07-3",
  title: "Что нового",
  publishedAt: "2026-08-07",
  items: [
    "Календарь онгоингов: что выходит сегодня и на этой неделе — на /schedule",
    "Шеринг эпизода с таймкодом (?t=) и более аккуратные превью в соцсетях",
    "Умнее поиск и быстрый доступ к недавним запросам",
    "Друзья и подписки + лента «друзья смотрят»",
    "Комнаты 2.0: очередь, реакции и синхронный просмотр",
    "Комментарии к эпизоду с привязкой к таймкоду",
    "Лайки на треды и шортсы",
    "Автоскип опенинга и выбор качества в плеере",
    "Импорт списков из Shikimori и экспорт своих",
    "Фильтры каталога: сезон, статус и «с плеером»",
    "Админ: флаги фич, джобы, метрики и защита resolve",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
