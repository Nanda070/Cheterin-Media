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
  id: "2026-08-18-player",
  title: "Что нового",
  publishedAt: "2026-08-18",
  items: [
    "Модераторы: пользователи, шортс, чредс и жалобы — без флагов, health и комнат",
      "Топ 100 — кнопка в избранных жанрах каталога, не в шапке",
      "Поиск аниме по снимку каталога (без живых AniLibria/Shikimori на каждый символ)",
    "A/B rollout флагов — процент раскатки в /admin/flags; эксперимент с порядком провайдеров в плеере",
    "Бэкап и восстановление SQLite в /admin/health — только для админов",
    "Виртуальная сетка каталога — плавный скролл при большом числе карточек",
    "Прогрев resolve-кэша top-100 из снимка каталога (job resolve_warmup)",
    "Итоги месяца: карточка в настройках с PNG и Web Share",
    "Сброс пароля по email через SMTP — ссылка на chetmedia.com/reset-password",
    "Shikimori OAuth: привязка в настройках и синхронизация списков при изменениях",
  ],
};

/** localStorage key for this release; value `"1"` means dismissed. */
export function whatsNewStorageKey(id: string = WHATS_NEW.id): string {
  return `chetmedia:whats-new:v:${id}`;
}
