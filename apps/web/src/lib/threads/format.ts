export function formatThreadUsername(username: string): string {
  const name = username.replace(/^@/, "").trim() || "admin";
  return `@${name}`;
}

/** Discord `<t:unix:f>` stand-in for the admin preview (Europe/Moscow). */
export function formatThreadDiscordLongDate(at: Date = new Date()): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(at);
}

/** Footer like `@nanda | 05.08.2026 в 15:00` (Europe/Moscow). */
export function formatThreadFooter(username: string, at: Date = new Date()): string {
  const name = formatThreadUsername(username).slice(1);
  const parts = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const day = get("day");
  const month = get("month");
  const year = get("year");
  const hour = get("hour");
  const minute = get("minute");

  return `@${name} | ${day}.${month}.${year} в ${hour}:${minute}`;
}

export function formatThreadWallDate(at: Date): string {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}
