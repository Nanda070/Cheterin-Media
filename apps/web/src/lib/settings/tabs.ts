export const SETTINGS_TABS = [
  { id: "profile", label: "Профиль" },
  { id: "security", label: "Безопасность" },
  { id: "lists", label: "Списки" },
  { id: "data", label: "Данные" },
  { id: "links", label: "Привязки" },
  { id: "notifications", label: "Уведомления" },
  { id: "player", label: "Плеер" },
  { id: "privacy", label: "Приватность" },
  { id: "appearance", label: "Оформление" },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

/** Old `?tab=` values redirect into the current IA. */
const TAB_ALIASES: Record<string, SettingsTabId> = {
  categories: "lists",
  export: "data",
  support: "data",
  archive: "data",
  import: "data",
  shikimori: "data",
  anixart: "data",
  notify: "notifications",
  digest: "notifications",
  mega: "player",
  features: "player",
  density: "appearance",
  ui: "appearance",
  theme: "appearance",
  franchise: "appearance",
};

export function parseSettingsTab(raw: string | null | undefined): SettingsTabId | null {
  if (!raw) return null;
  if (TAB_ALIASES[raw]) return TAB_ALIASES[raw];
  return SETTINGS_TABS.some((t) => t.id === raw) ? (raw as SettingsTabId) : null;
}
