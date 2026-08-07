export type CatalogGenreMeta = { name: string; count: number };

export const CATALOG_SORT_OPTIONS = [
  { value: "", label: "По умолчанию" },
  { value: "popular", label: "Популярность" },
  { value: "rating", label: "Рейтинг" },
  { value: "year", label: "Год выхода" },
  { value: "episodes", label: "Кол-во серий" },
  { value: "title", label: "Название А–Я" },
] as const;

export function buildCatalogHref(params: {
  q?: string;
  genre?: string[];
  sort?: string;
  order?: string;
  page?: number;
  season?: string;
  status?: string;
  studio?: string;
  hasPlayer?: boolean;
}) {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set("q", params.q.trim());
  if (params.genre?.length) sp.set("genre", params.genre.join(","));
  if (params.sort) sp.set("sort", params.sort);
  if (params.order && params.sort) sp.set("order", params.order);
  if (params.season?.trim()) sp.set("season", params.season.trim());
  if (params.status?.trim()) sp.set("status", params.status.trim());
  if (params.studio?.trim()) sp.set("studio", params.studio.trim());
  if (params.hasPlayer) sp.set("hasPlayer", "1");
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/catalog?${qs}` : "/catalog";
}
