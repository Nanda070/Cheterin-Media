export const SETTINGS_TABS = [
  { id: "profile", label: "Профиль" },
  { id: "security", label: "Безопасность" },
  { id: "lists", label: "Списки" },
  { id: "links", label: "Привязки" },
] as const;

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

/** Old `?tab=categories` redirects into the unified lists tab. */
const TAB_ALIASES: Record<string, SettingsTabId> = {
  categories: "lists",
};

export function parseSettingsTab(raw: string | null | undefined): SettingsTabId | null {
  if (!raw) return null;
  if (TAB_ALIASES[raw]) return TAB_ALIASES[raw];
  return SETTINGS_TABS.some((t) => t.id === raw) ? (raw as SettingsTabId) : null;
}
