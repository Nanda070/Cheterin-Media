/**
 * Invariant checks for search normalize (ё→е, RU digits↔words).
 * Usage (from apps/web): npx tsx scripts/check-search-normalize.ts
 */
import { normalizeTitleKey, titleMatchRank } from "../src/lib/search/rank";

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
assert(normalizeTitleKey("чёрный клевер") === "черный клевер", "чёрный → черный");
assert(
  titleMatchRank("черный клевер", ["Чёрный клевер"]) === 100,
  "query без ё matches title with ё (exact after fold)",
);
assert(
  normalizeTitleKey("Тетрадь смерти") === "тетрадь смерти",
  "Death Note RU key (case/punct)",
);

// --- digits ↔ words ---
assert(normalizeTitleKey("десять") === "10", "десять → 10");
assert(normalizeTitleKey("10") === "10", "10 stays 10");
assert(normalizeTitleKey("двадцать пять") === "25", "двадцать пять → 25");
assert(normalizeTitleKey("двадцатьпять") !== "25", "no space compound stays literal");
assert(normalizeTitleKey("ноль") === "0", "ноль → 0");
assert(normalizeTitleKey("одиннадцать") === "11", "одиннадцать → 11");
assert(normalizeTitleKey("девяносто девять") === "99", "99");
assert(normalizeTitleKey("сорок") === "40", "сорок → 40");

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

// Does not eat non-number words
assert(normalizeTitleKey("наруто") === "наруто", "plain title unchanged");

if (failed) {
  console.error(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall ok");
