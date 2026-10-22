import { normalizeTitleKey } from "@/lib/search/rank";

/**
 * Final dedupe for catalog cards that were assembled on the web side.
 *
 * The bridge already merges within one `/catalog/unified` response, but search
 * fans out over several queries (aliases, RU + EN) and unions the responses by
 * card id — one anime can then arrive as `al5158` and `kd1535`. Merge those
 * here, conservatively: a hidden series is worse than a visible duplicate.
 *
 * Hard rules:
 * - different `shikimori_id` → never the same card;
 * - a shared `source_ids` entry or `shikimori_id` → same card;
 * - otherwise same title_en (or RU title) + same season + same kind (TV / OVA /
 *   movie) + compatible year.
 */

export type DedupeCard = {
  id?: string | number | null;
  title?: string | null;
  title_en?: string | null;
  year?: number | null;
  type?: string | null;
  episodes_total?: number | null;
  shikimori_id?: string | number | null;
  primary_provider?: string | null;
  providers?: string[] | null;
  source_ids?: Partial<Record<string, string | number>> | null;
  poster?: string | null;
  backdrop?: string | null;
  description?: string | null;
  genres?: string[] | null;
  score?: number | null;
  rating?: number | null;
  [key: string]: unknown;
};

/** Lower = preferred canonical identity (matches the bridge `_PROVIDER_RANK`). */
const PROVIDER_RANK: Record<string, number> = {
  anilibria: 0,
  alloha: 1,
  kodik: 2,
  collaps: 3,
  animevost: 9,
};

type Kind = "tv" | "ova" | "movie" | "special";

export type TitleIdentity = { season: number; kind: Kind };

const KIND_RE: Array<[Kind, RegExp]> = [
  ["ova", /\b(?:ova|ona|ова|она|oad)\b|\[\s*(?:ova|ona|ова|она)\b/i],
  ["movie", /\b(?:movie|film|фильм|полнометражн\w*)\b|\[\s*(?:movie|фильм)\b/i],
  ["special", /\b(?:special|спэшл|спешл|спецвыпуск)\b|\[\s*(?:special|спэшл)\b/i],
];

/** Season / kind markers a title carries ("[ТВ-2]", "Part 2", "OVA", "… 2"). */
export function titleIdentity(
  ...titles: Array<string | null | undefined>
): TitleIdentity {
  let season = 1;
  let kind: Kind = "tv";
  for (const raw of titles) {
    const t = String(raw ?? "");
    if (!t) continue;
    for (const [k, re] of KIND_RE) {
      if (re.test(t)) kind = k;
    }
    const bracket = t.match(/\[\s*(?:тв|tv)\s*[-\s]?(\d+)?\s*\]/i);
    if (bracket?.[1]) season = Math.max(season, Number(bracket[1]));
    const word = t.match(
      /\b(?:season|сезон|s)\s*(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\s+season\b|\b(\d{1,2})-?й\s+сезон\b/i,
    );
    const n = Number(word?.[1] || word?.[2] || word?.[3]);
    if (n >= 2) season = Math.max(season, n);
    // Trailing small digit: «Cyberpunk: Edgerunners 2», «Ванпанчмен 2».
    const tail = t.replace(/\[[^\]]*\]/g, " ").trim().match(/\s([2-9])$/);
    if (tail) season = Math.max(season, Number(tail[1]));
  }
  return { season, kind };
}

function rank(card: DedupeCard): number {
  return PROVIDER_RANK[String(card.primary_provider || "")] ?? 99;
}

function shikiId(card: DedupeCard): string {
  const raw = card.shikimori_id;
  if (raw == null) return "";
  const s = String(raw).trim();
  return /^\d+$/.test(s) && s !== "0" ? s : "";
}

function sourceKeys(card: DedupeCard): string[] {
  const keys: string[] = [];
  for (const [provider, id] of Object.entries(card.source_ids || {})) {
    if (id != null && String(id)) keys.push(`${provider}:${id}`);
  }
  if (card.id != null && String(card.id)) keys.push(`id:${card.id}`);
  return keys;
}

function titleKeys(card: DedupeCard): string[] {
  const keys: string[] = [];
  for (const t of [card.title_en, card.title]) {
    const k = normalizeTitleKey(String(t ?? "").replace(/\[[^\]]*\]/g, " "));
    if (k.length >= 3 && !keys.includes(k)) keys.push(k);
  }
  return keys;
}

function yearsCompatible(a: DedupeCard, b: DedupeCard): boolean {
  // AniLibria's `year` is the year of THEIR release, not the premiere
  // («Тетрадь смерти»: AL 2017, Kodik 2006), so a gap against an AniLibria
  // card says nothing. Remakes among Kodik/Alloha cards still use the gap.
  if (a.primary_provider === "anilibria" || b.primary_provider === "anilibria") {
    return true;
  }
  const ya = Number(a.year) || 0;
  const yb = Number(b.year) || 0;
  if (ya && yb) return Math.abs(ya - yb) <= 1;
  // One side knows the year: the English title + season + kind already agree.
  if (ya || yb) return true;
  // Neither knows it: only trust identical, known episode counts.
  const ea = Number(a.episodes_total) || 0;
  const eb = Number(b.episodes_total) || 0;
  return ea > 0 && ea === eb;
}

/** Providers use different vocabularies («TV» / «anime-serial» / «Фильм»). */
function typeClass(raw: unknown): Kind | "" {
  const t = String(raw ?? "").toLowerCase();
  if (!t) return "";
  if (/movie|film|фильм/.test(t)) return "movie";
  if (/ova|ona|oad|ова/.test(t)) return "ova";
  if (/special|спэшл|спешл/.test(t)) return "special";
  if (/tv|serial|сериал/.test(t)) return "tv";
  return "";
}

/**
 * A 1-episode card next to a long one is NOT proof of a movie: AniLibria often
 * lists a single released episode of a 37-episode series. Only an explicit
 * movie marker on the short side counts.
 */
function looksLikeMovieVsSeries(a: DedupeCard, b: DedupeCard): boolean {
  const ea = Number(a.episodes_total) || 0;
  const eb = Number(b.episodes_total) || 0;
  const [short, long] = ea > 0 && ea <= eb ? [a, b] : [b, a];
  const es = Number(short.episodes_total) || 0;
  const el = Number(long.episodes_total) || 0;
  if (!(es === 1 && el > 3)) return false;
  return (
    typeClass(short.type) === "movie" ||
    titleIdentity(short.title, short.title_en).kind === "movie"
  );
}

export function isSameCatalogTitle(a: DedupeCard, b: DedupeCard): boolean {
  const sa = shikiId(a);
  const sb = shikiId(b);
  if (sa && sb) return sa === sb;

  const keysB = new Set(sourceKeys(b));
  if (sourceKeys(a).some((k) => keysB.has(k))) return true;

  const ia = titleIdentity(a.title, a.title_en);
  const ib = titleIdentity(b.title, b.title_en);
  if (ia.season !== ib.season || ia.kind !== ib.kind) return false;

  const typeA = typeClass(a.type);
  const typeB = typeClass(b.type);
  if (typeA && typeB && typeA !== typeB) return false;
  if (looksLikeMovieVsSeries(a, b)) return false;
  if (!yearsCompatible(a, b)) return false;

  // title_en is the stable cross-catalog key; fall back to the RU title only
  // when a side has no English title at all.
  const enA = normalizeTitleKey(String(a.title_en ?? "").replace(/\[[^\]]*\]/g, " "));
  const enB = normalizeTitleKey(String(b.title_en ?? "").replace(/\[[^\]]*\]/g, " "));
  if (enA.length >= 3 && enB.length >= 3) return enA === enB;
  const kb = new Set(titleKeys(b));
  return titleKeys(a).some((k) => kb.has(k));
}

function mergeCards<T extends DedupeCard>(a: T, b: T): T {
  const [base, donor] = rank(b) < rank(a) ? [b, a] : [a, b];
  const providers = [
    ...new Set([...(base.providers || []), ...(donor.providers || [])]),
  ];
  const sourceIds = { ...(donor.source_ids || {}), ...(base.source_ids || {}) };
  const merged: T = { ...base };
  if (providers.length) merged.providers = providers;
  if (Object.keys(sourceIds).length) merged.source_ids = sourceIds;
  for (const key of [
    "poster",
    "backdrop",
    "description",
    "shikimori_id",
    "year",
    "type",
    "episodes_total",
    "title_en",
  ] as const) {
    if (!merged[key] && donor[key]) {
      (merged as Record<string, unknown>)[key] = donor[key];
    }
  }
  if (!merged.genres?.length && donor.genres?.length) merged.genres = donor.genres;
  const score = Math.max(
    Number(base.score ?? base.rating) || 0,
    Number(donor.score ?? donor.rating) || 0,
  );
  if (score > 0) {
    merged.score = score;
    merged.rating = score;
  }
  // A short primary list must not hide what the other provider already has.
  const eps = Math.max(
    Number(base.episodes_total) || 0,
    Number(donor.episodes_total) || 0,
  );
  if (eps > 0) merged.episodes_total = eps;
  return merged;
}

/** Stable: first occurrence keeps its position; the better identity wins the card. */
export function dedupeCatalogCards<T extends DedupeCard>(cards: T[]): T[] {
  if (cards.length < 2) return cards;
  const out: T[] = [];
  for (const card of cards) {
    const idx = out.findIndex((existing) => isSameCatalogTitle(existing, card));
    if (idx < 0) out.push(card);
    else out[idx] = mergeCards(out[idx], card);
  }
  return out.length === cards.length ? cards : out;
}

/**
 * Different anime that providers title identically («Ван-Пис» the series vs
 * its OVA): show the English title so the two cards are tell-apart-able.
 * Slugs are untouched.
 */
export function labelCollidingTitles<T extends DedupeCard>(cards: T[]): T[] {
  const groups = new Map<string, number[]>();
  cards.forEach((card, i) => {
    const k = normalizeTitleKey(String(card.title ?? ""));
    if (!k) return;
    groups.set(k, [...(groups.get(k) || []), i]);
  });
  let out: T[] | null = null;
  for (const idxs of groups.values()) {
    if (idxs.length < 2) continue;
    for (const i of idxs) {
      const card = cards[i];
      const en = String(card.title_en ?? "").trim();
      if (!en || !card.title || normalizeTitleKey(en) === normalizeTitleKey(card.title))
        continue;
      out ??= [...cards];
      out[i] = { ...card, title: `${card.title} (${en})` };
    }
  }
  return out ?? cards;
}

export function tidyCatalogCards<T extends DedupeCard>(cards: T[]): T[] {
  return labelCollidingTitles(dedupeCatalogCards(cards));
}
