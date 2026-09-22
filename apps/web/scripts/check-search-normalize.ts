/**
 * Invariant checks for search normalize (ё→е, RU digits↔words, soft cases, caps).
 * Usage (from apps/web): npx tsx scripts/check-search-normalize.ts
 */
import {
  clampSearchQuery,
  isUsableSearchQuery,
  MAX_SEARCH_QUERY_LENGTH,
  MIN_SEARCH_QUERY_LENGTH,
  normalizeTitleKey,
  ruWordsSoftMatch,
  titleMatchRank,
} from "../src/lib/search/rank";
import { expandSearchQueries, fuzzyTitleMatchRank } from "../src/lib/search/fuzzy";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

// --- ё → е ---
assert(normalizeTitleKey("Тётя") === normalizeTitleKey("Тетя"), "ё folds to е");
assert(normalizeTitleKey("Ёжик") === "ежик", "Ё uppercase folds via toLowerCase");
assert(normalizeTitleKey("чёрный клевер") === "черный клевер", "чёрный → черный");
assert(
  titleMatchRank("черный клевер", ["Чёрный клевер"]) === 100,
  "query без ё matches title with ё (exact after fold)",
);
assert(
  normalizeTitleKey("Тетрадь смерти") === "тетрадь смерти",
  "Death Note RU key (case/punct)",
);

// --- case / punctuation / phrases ---
assert(
  normalizeTitleKey("  Black   Clover!! ") === "black clover",
  "latin case + punct + multi-space",
);
assert(
  normalizeTitleKey("Attack on Titan") === normalizeTitleKey("attack-on-titan"),
  "hyphen ≡ spaces",
);
assert(
  titleMatchRank("black clover", ["Black Clover", "BLACK CLOVER"]) === 100,
  "case-insensitive exact rank",
);

// --- digits ↔ words ---
assert(normalizeTitleKey("десять") === "10", "десять → 10");
assert(normalizeTitleKey("10") === "10", "10 stays 10");
assert(normalizeTitleKey("двадцать пять") === "25", "двадцать пять → 25");
assert(normalizeTitleKey("двадцать-пять") === "25", "hyphen compound → 25");
assert(normalizeTitleKey("двадцатьпять") !== "25", "no space compound stays literal");
assert(normalizeTitleKey("ноль") === "0", "ноль → 0");
assert(normalizeTitleKey("нуль") === "0", "нуль → 0");
assert(normalizeTitleKey("одиннадцать") === "11", "одиннадцать → 11");
assert(normalizeTitleKey("девяносто девять") === "99", "99");
assert(normalizeTitleKey("сорок") === "40", "сорок → 40");
assert(normalizeTitleKey("сто") === "сто", "сто (100) not canonicalized");

assert(
  normalizeTitleKey("сезон десять") === normalizeTitleKey("сезон 10"),
  "сезон десять ≡ сезон 10",
);
assert(
  titleMatchRank("десять", ["Наруто 10", "что-то десять"]) >= 40,
  "query «десять» matches titles with 10 / десять",
);
assert(
  titleMatchRank("10", ["Сезон десять", "Episode Ten"]) >= 40,
  "query «10» matches «Сезон десять»",
);

// Gender forms
assert(normalizeTitleKey("одна") === "1", "одна → 1");
assert(normalizeTitleKey("две") === "2", "две → 2");
assert(normalizeTitleKey("одно") === "1", "одно → 1");

// Does not eat non-number words
assert(normalizeTitleKey("наруто") === "наруто", "plain title unchanged");

// --- soft declensions (feasible, not full stemming) ---
assert(ruWordsSoftMatch("тетрадь", "тетради"), "тетрадь ≈ тетради");
assert(ruWordsSoftMatch("сезон", "сезона"), "сезон ≈ сезона (prefix)");
assert(!ruWordsSoftMatch("белый", "белка"), "белый ≉ белка (false-positive guard)");
assert(
  titleMatchRank("тетради смерти", ["Тетрадь смерти"]) >= 50,
  "declension phrase soft-match ≥50",
);
assert(
  titleMatchRank("тетради смерти", ["Тетрадь смерти"]) < 100,
  "declension is not exact-key equal",
);
assert(
  fuzzyTitleMatchRank("тетради смерти", ["Тетрадь смерти"]) >= 50,
  "fuzzy path also ranks declension phrase",
);

// --- empty / invalid ---
assert(normalizeTitleKey("") === "", "empty → empty");
assert(normalizeTitleKey("   ") === "", "whitespace → empty");
assert(normalizeTitleKey("!!!@@@") === "", "punct-only → empty");
assert(normalizeTitleKey("\n\t") === "", "control whitespace → empty");
assert(titleMatchRank("", ["Наруто"]) === 0, "empty query rank 0");
assert(titleMatchRank("!!", ["Наруто"]) === 0, "punct-only query rank 0");
assert(titleMatchRank("наруто", [null, undefined, ""]) === 0, "nullish titles rank 0");
assert(!isUsableSearchQuery(""), "empty not usable");
assert(!isUsableSearchQuery("a"), "1 char not usable");
assert(!isUsableSearchQuery("  a  "), "1 char after trim not usable");
assert(isUsableSearchQuery("ab"), "2 chars usable");
assert(expandSearchQueries("").length === 0, "expand empty → []");
assert(expandSearchQueries("!").length === 0, "expand punct-only → []");

// --- long query cap ---
assert(MAX_SEARCH_QUERY_LENGTH === 120, "MAX_SEARCH_QUERY_LENGTH = 120");
assert(MIN_SEARCH_QUERY_LENGTH === 2, "MIN_SEARCH_QUERY_LENGTH = 2");
const long = "а".repeat(MAX_SEARCH_QUERY_LENGTH + 50);
assert(clampSearchQuery(long).length === MAX_SEARCH_QUERY_LENGTH, "clamp to 120");
assert(isUsableSearchQuery(long), "long query usable after clamp");
assert(
  normalizeTitleKey("x".repeat(10_000)).length <= 512,
  "normalizeTitleKey caps pathological input",
);
assert(
  expandSearchQueries(long).length >= 1,
  "expand clamps long query instead of exploding",
);

// --- mixed phrase + number ---
assert(
  normalizeTitleKey("Наруто сезон двадцать один") ===
    normalizeTitleKey("наруто сезон 21"),
  "phrase + compound number",
);

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall ok");
