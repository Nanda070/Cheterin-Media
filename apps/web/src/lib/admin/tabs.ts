export const ADMIN_TABS = [
  { id: "users", label: "Пользователи", adminOnly: false, group: "moderation" },
  { id: "threads", label: "Чреды", adminOnly: false, group: "moderation" },
  { id: "moderation", label: "Жалобы", adminOnly: false, group: "moderation" },
  { id: "tickets", label: "Тикеты", adminOnly: false, group: "moderation" },
  { id: "matching", label: "Матчинг", adminOnly: true, group: "content" },
  { id: "drops", label: "Дропы", adminOnly: true, group: "content" },
  { id: "challenge", label: "Челлендж", adminOnly: true, group: "content" },
  { id: "rooms", label: "Комнаты", adminOnly: true, group: "ops" },
  { id: "health", label: "Состояние", adminOnly: true, group: "ops" },
  { id: "flags", label: "Флаги", adminOnly: true, group: "system" },
  { id: "audit", label: "Аудит", adminOnly: true, group: "system" },
] as const;

export type AdminTabId = (typeof ADMIN_TABS)[number]["id"];

export const ADMIN_TAB_GROUPS = [
  { id: "moderation", label: "Модерация" },
  { id: "content", label: "Контент" },
  { id: "ops", label: "Ops" },
  { id: "system", label: "Система" },
] as const;

export type AdminTabGroupId = (typeof ADMIN_TAB_GROUPS)[number]["id"];

const META: Record<AdminTabId, { title: string; description: string }> = {
  users: { title: "Пользователи", description: "Управление пользователями" },
  rooms: { title: "Комнаты", description: "Комнаты совместного просмотра" },
  threads: { title: "Чреды", description: "Модерация чредов" },
  moderation: {
    title: "Жалобы",
    description: "Жалобы на чреды, комментарии и шортсы",
  },
  tickets: { title: "Тикеты", description: "DMCA и обращения" },
  drops: { title: "Дропы", description: "Управление дропами" },
  challenge: {
    title: "Челлендж недели",
    description: "Редакционный челлендж и бейдж",
  },
  matching: { title: "Матчинг", description: "Привязка провайдеров к тайтлам" },
  health: { title: "Состояние", description: "Состояние сервисов" },
  flags: { title: "Флаги", description: "Управление функциями и раскаткой" },
  audit: { title: "Аудит", description: "Журнал действий админов" },
};

export function parseAdminTab(
  raw: string | null | undefined,
  isAdmin: boolean,
): AdminTabId {
  const id = String(raw || "users").trim().toLowerCase();
  const tab = ADMIN_TABS.find((t) => t.id === id);
  if (!tab) return "users";
  if (tab.adminOnly && !isAdmin) return "users";
  return tab.id;
}

export function adminTabMeta(id: AdminTabId): { title: string; description: string } {
  return META[id] ?? META.users;
}

export const ADMIN_LAST_TAB_KEY = "chetmedia:admin:last-tab";
