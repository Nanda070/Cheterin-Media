import {
  clampSearchQuery,
  isUsableSearchQuery,
  normalizeTitleKey,
  titleMatchRank,
} from "@/lib/search/rank";

/** Simple Levenshtein distance for short typo tolerance. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array<number>(cols);
  const cur = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    cur[0] = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j < cols; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

/** Common RU/EN aliases / typos → canonical hint for search ranking boost. */
const ALIASES: Record<string, string[]> = {
  naruto: ["наруто", "naruto"],
  onepiece: ["ван пис", "one piece", "ванпис"],
  aot: ["атака титанов", "attack on titan", "shingeki"],
  jjk: ["магическая битва", "jujutsu kaisen", "джджк"],
  demonslayer: ["клинок рассекающий демонов", "demon slayer", "kimetsu"],
  bleach: ["блич", "bleach"],
  deathnote: ["тетрадь смерти", "death note"],
  csm: ["человек бензопила", "chainsaw man", "chainsaw"],
  fma: ["стальной алхимик", "fullmetal alchemist", "fmab"],
  hxh: ["хантер х хантер", "hunter x hunter", "hunter"],
  sao: ["мастер меча онлайн", "sword art online"],
  rezero: ["ре зеро", "re zero", "re:zero"],
  spyxfamily: ["семья шпиона", "spy x family", "spy family"],
};

/** Short alias + full titles for a query (e.g. jjk → jujutsu kaisen). */
export function expandSearchQueries(query: string): string[] {
  const q = clampSearchQuery(query);
  if (!isUsableSearchQuery(q)) return [];
  const needle = normalizeTitleKey(q);
  const out: string[] = [q];
  const seen = new Set<string>([needle]);

  for (const [aliasKey, variants] of Object.entries(ALIASES)) {
    const keys = [aliasKey, ...variants].map(normalizeTitleKey);
    const queryHits = keys.some(
      (k) => k === needle || (needle.length >= 3 && (k.includes(needle) || needle.includes(k))),
    );
    if (!queryHits) continue;
    for (const v of [aliasKey, ...variants]) {
      const nk = normalizeTitleKey(v);
      if (!nk || seen.has(nk)) continue;
      seen.add(nk);
      out.push(v);
    }
  }
  return out;
}

function aliasBoost(query: string, titles: Array<string | null | undefined>): number {
  const needle = normalizeTitleKey(query);
  if (!needle) return 0;
  let best = 0;
  for (const [aliasKey, variants] of Object.entries(ALIASES)) {
    // Include the short key (jjk, aot) — previously only variants were checked.
    const keys = [aliasKey, ...variants].map(normalizeTitleKey);
    const queryHits = keys.some(
      (k) => k === needle || k.includes(needle) || needle.includes(k),
    );
    if (!queryHits) continue;
    for (const raw of titles) {
      if (!raw) continue;
      const t = normalizeTitleKey(raw);
      if (keys.some((k) => k.length >= 3 && (t.includes(k) || k.includes(t)))) {
        best = Math.max(best, 70);
      }
    }
  }
  return best;
}

function fuzzyBoost(query: string, titles: Array<string | null | undefined>): number {
  const needle = normalizeTitleKey(query);
  if (needle.length < 3 || needle.length > 24) return 0;
  let best = 0;
  for (const raw of titles) {
    if (!raw) continue;
    const key = normalizeTitleKey(raw);
    const words = key.split(" ").filter(Boolean);
    for (const w of [key, ...words]) {
      if (w.length < 3) continue;
      // Compare against first N chars for long titles.
      const slice = w.slice(0, Math.max(needle.length + 2, needle.length));
      const dist = editDistance(needle, slice.length > needle.length + 2 ? w.slice(0, needle.length) : slice);
      const maxDist = needle.length <= 4 ? 1 : 2;
      if (dist > 0 && dist <= maxDist) {
        best = Math.max(best, 35 - dist * 5);
      }
    }
  }
  return best;
}

/**
 * Rank with exact/prefix/contains + alias + light typo tolerance.
 * Higher is better; 0 = no match.
 */
export function fuzzyTitleMatchRank(
  query: string,
  titles: Array<string | null | undefined>,
): number {
  const base = titleMatchRank(query, titles);
  if (base >= 40) return Math.max(base, aliasBoost(query, titles));
  return Math.max(base, aliasBoost(query, titles), fuzzyBoost(query, titles));
}

export function sortByFuzzyTitleMatch<T>(
  items: T[],
  query: string,
  getTitles: (item: T) => Array<string | null | undefined>,
): T[] {
  return [...items]
    .map((item, index) => ({
      item,
      index,
      rank: fuzzyTitleMatchRank(query, getTitles(item)),
    }))
    .filter((row) => row.rank > 0)
    .sort((a, b) => b.rank - a.rank || a.index - b.index)
    .map((row) => row.item);
}
