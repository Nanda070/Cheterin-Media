/** Parse JSON string[] prefs safely. */
export function parseStringList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
}

export function cardMatchesBlacklist(
  card: {
    slug?: string | null;
    title?: string | null;
    title_en?: string | null;
    genres?: unknown;
    id?: unknown;
    shikimori_id?: unknown;
  },
  genres: string[],
  titles: string[],
): boolean {
  if (!genres.length && !titles.length) return false;
  const cardGenres = Array.isArray(card.genres)
    ? card.genres.map((g) => String(g).toLowerCase())
    : [];
  if (genres.some((g) => cardGenres.some((cg) => cg.includes(g) || g.includes(cg)))) {
    return true;
  }
  const slug = String(card.slug || "").toLowerCase();
  const title = String(card.title || "").toLowerCase();
  const titleEn = String(card.title_en || "").toLowerCase();
  const id = String(card.shikimori_id || card.id || "").toLowerCase();
  return titles.some(
    (t) =>
      (slug && slug === t) ||
      (id && id === t) ||
      (title && title.includes(t)) ||
      (titleEn && titleEn.includes(t)),
  );
}

export function filterBlacklisted<T extends Parameters<typeof cardMatchesBlacklist>[0]>(
  cards: T[],
  genresRaw: string | null | undefined,
  titlesRaw: string | null | undefined,
): T[] {
  const genres = parseStringList(genresRaw);
  const titles = parseStringList(titlesRaw);
  if (!genres.length && !titles.length) return cards;
  return cards.filter((c) => !cardMatchesBlacklist(c, genres, titles));
}
