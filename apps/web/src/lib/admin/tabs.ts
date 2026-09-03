export const ADMIN_TABS = [
  { id: "users", label: "Пользователи", adminOnly: false },
  { id: "rooms", label: "Комнаты", adminOnly: true },
  { id: "threads", label: "Чреды", adminOnly: false },
  { id: "moderation", label: "Жалобы", adminOnly: false },
  { id: "tickets", label: "Тикеты", adminOnly: false },
  { id: "drops", label: "Дропы", adminOnly: true },
  { id: "matching", label: "Матчинг", adminOnly: true },
  { id: "health", label: "Состояние", adminOnly: true },
  { id: "flags", label: "Флаги", adminOnly: true },
  { id: "audit", label: "Аудит", adminOnly: true },
] as const;

export type AdminTabId = (typeof ADMIN_TABS)[number]["id"];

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
