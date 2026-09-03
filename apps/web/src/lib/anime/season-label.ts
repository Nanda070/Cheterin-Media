const SEASON_RU: Record<string, string> = {
  winter: "Зима",
  spring: "Весна",
  summer: "Лето",
  fall: "Осень",
  autumn: "Осень",
};

const SEASON_RE = "winter|spring|summer|fall|autumn";
const YEAR_RE = "(?:19|20)\\d{2}";

/**
 * Human Russian label for anime season keys (display only).
 * e.g. fall_2023 → «Осень 2023», 1995_winter → «Зима 1995».
 */
export function formatAnimeSeason(
  raw: string | null | undefined,
): string | null {
  if (raw == null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLowerCase().replace(/[\s\-]+/g, "_");

  let m = normalized.match(
    new RegExp(`^(${SEASON_RE})_(${YEAR_RE})$`),
  );
  if (m) return `${SEASON_RU[m[1]]} ${m[2]}`;

  // Shikimori-style year_season
  m = normalized.match(new RegExp(`^(${YEAR_RE})_(${SEASON_RE})$`));
  if (m) return `${SEASON_RU[m[2]]} ${m[1]}`;

  if (new RegExp(`^${YEAR_RE}$`).test(normalized)) return normalized;

  const seasonMatch = normalized.match(new RegExp(`(?:^|_)(${SEASON_RE})(?:_|$)`));
  const yearMatch = normalized.match(new RegExp(`(?:^|_)(${YEAR_RE})(?:_|$)`));
  if (seasonMatch && yearMatch) {
    return `${SEASON_RU[seasonMatch[1]]} ${yearMatch[1]}`;
  }

  return null;
}
