/** Built-in anime list statuses (backend enums). Hiding is per-user UI only. */
export const DEFAULT_LIST_STATUSES = [
  "watching",
  "planned",
  "completed",
  "dropped",
  "rewatching",
] as const;

export type DefaultListStatus = (typeof DEFAULT_LIST_STATUSES)[number];

export const DEFAULT_LIST_LABELS: Record<DefaultListStatus, string> = {
  watching: "Смотрю",
  planned: "В планах",
  completed: "Просмотрено",
  dropped: "Брошено",
  rewatching: "Пересмотр",
};

export const DEFAULT_LIST_STATUS_SET = new Set<string>(DEFAULT_LIST_STATUSES);

export function parseHiddenDefaultLists(raw: string | null | undefined): DefaultListStatus[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is DefaultListStatus =>
        typeof s === "string" && DEFAULT_LIST_STATUS_SET.has(s),
    );
  } catch {
    return [];
  }
}

export function serializeHiddenDefaultLists(statuses: Iterable<string>): string {
  const unique = [
    ...new Set(
      [...statuses].filter((s): s is DefaultListStatus => DEFAULT_LIST_STATUS_SET.has(s)),
    ),
  ];
  return JSON.stringify(unique);
}
