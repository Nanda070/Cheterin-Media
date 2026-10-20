/**
 * Invariant checks for search/top franchise collapse.
 * Usage (from apps/web): npx tsx scripts/check-search-franchise-collapse.ts
 */
import { collapseSearchFranchises } from "../src/lib/search/franchise-collapse";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const items = [
  {
    slug: "cyberpunk-edgerunners-al9307",
    title: "Киберпанк: Бегущие по краю",
    titleEn: "Cyberpunk: Edgerunners",
  },
  {
    slug: "2049-jue-chu-feng-sheng-kd102439",
    title: "Киберпанк 2049: Битва роботов",
    titleEn: "2049+jue chu feng sheng",
  },
  {
    slug: "cyberpunk-edgerunners-2-kd61990",
    title: "Киберпанк: Бегущие по краю [ТВ-2]",
    titleEn: "Cyberpunk: Edgerunners 2",
  },
];

const out = collapseSearchFranchises(items, true);
const edgerunners = out.find((x) => x.slug.startsWith("cyberpunk-edgerunners"));
assert(out.length === 2, `Edgerunners S1+S2 grouped, Cyberpunk 2049 separate (got ${out.length})`);
assert(edgerunners?.slug === "cyberpunk-edgerunners-al9307", "collapsed card opens S1");
assert(edgerunners?.title === "Киберпанк: Бегущие по краю", "collapsed card keeps the full S1 title");
assert(edgerunners?.seasonBadge === "S1–S2", `badge S1–S2 (got ${edgerunners?.seasonBadge})`);
assert(
  out.some((x) => x.slug === "2049-jue-chu-feng-sheng-kd102439" && x.groupedCount === 1),
  "Cyberpunk 2049 stays its own card",
);

const flat = collapseSearchFranchises(items, false);
assert(flat.length === 3, "flat mode keeps every season");

if (failed) {
  console.error(`\n${failed} search franchise-collapse invariant(s) failed`);
  process.exit(1);
}
console.log("\nsearch franchise-collapse: all invariants passed");
