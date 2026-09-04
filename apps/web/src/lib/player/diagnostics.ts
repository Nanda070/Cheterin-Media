/**
 * Human-readable RU diagnostics for «почему не играет».
 */

export type PlayerDiagKind = "loading" | "cdn" | "match" | "token" | "network" | "episode" | "ok";

export type PlayerDiag = {
  kind: PlayerDiagKind;
  /** Short label for empty state eyebrow. */
  label: string;
  /** Human status line. */
  summary: string;
  /** Optional tip. */
  tip?: string;
};

export function diagnosePlayerEmpty(opts: {
  providersLoading: boolean;
  bridgeOk: boolean;
  episodesTotal: number;
  episode: number;
  hasSources: boolean;
  lastError?: string | null;
}): PlayerDiag {
  if (opts.hasSources) {
    return { kind: "ok", label: "Ок", summary: "Источник найден." };
  }
  if (opts.providersLoading) {
    return {
      kind: "loading",
      label: "Ищем плеер",
      summary: "Подключаем CDN и ищем совпадение тайтла — обычно несколько секунд.",
    };
  }
  const err = (opts.lastError || "").toLowerCase();
  if (err.includes("token") || err.includes("403") || err.includes("auth")) {
    return {
      kind: "token",
      label: "Доступ к потоку",
      summary: "Токен или доступ к видео истекли / отклонены.",
      tip: "Нажмите «Искать снова» или переключите плеер.",
    };
  }
  if (err.includes("network") || err.includes("fetch") || err.includes("timeout") || err.includes("failed to fetch")) {
    return {
      kind: "network",
      label: "Сеть",
      summary: "Не удалось связаться с источником — сеть или блокировка.",
      tip: "Проверьте соединение и попробуйте другой плеер.",
    };
  }
  if (!opts.bridgeOk) {
    return {
      kind: "cdn",
      label: "CDN / мост",
      summary: "Сервис видео временно недоступен (мост или CDN).",
      tip: "Обновите страницу чуть позже.",
    };
  }
  if (opts.episodesTotal <= 0) {
    return {
      kind: "match",
      label: "Совпадение",
      summary: "Тайтл не сопоставлен ни с одним плеером.",
      tip: "Переключите плеер (Kodik / Alloha) или повторите поиск.",
    };
  }
  return {
    kind: "episode",
    label: "Серия",
    summary: `Серия ${opts.episode} не отдаётся текущим источником.`,
    tip: "Выберите другой плеер или дождитесь появления серии.",
  };
}
