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
  id: "2026-08-08-2",
  title: "Что нового",
  publishedAt: "2026-08-08",
  items: [
    "Комнаты: очередь и реакции снова работают как задумано",
    "PWA: сервис-воркер больше не копит HTML/сессии в кэше",
    "Жалобы и гостевые коды — защита от спама",
    "Cinema Mode в плеере — и в комнатах синхронно с хостом",
    "Watch stamp: красивая карточка «я досмотрел» для шеринга",
    "Drop Night — общий старт серии с обратным отсчётом",
    "Внутрисайтовые уведомления о новых сериях (колокольчик)",
    "Рекомендации «По твоему вкусу» и серии просмотра на профиле",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
