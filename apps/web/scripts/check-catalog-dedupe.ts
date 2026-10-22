/**
 * Web-side catalog dedupe invariants (search unions several bridge responses).
 * Usage (from apps/web): npx tsx scripts/check-catalog-dedupe.ts
 */
import { parseCatalogSlug } from "../src/lib/anicli/client";
import {
  dedupeCatalogCards,
  tidyCatalogCards,
  titleIdentity,
  type DedupeCard,
} from "../src/lib/catalog/dedupe";

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const card = (c: DedupeCard): DedupeCard => ({
  providers: c.primary_provider ? [c.primary_provider] : [],
  ...c,
});
const ids = (cards: DedupeCard[]) => cards.map((c) => String(c.id));

// --- Same anime arriving from two queries ---
const dn = dedupeCatalogCards([
  card({ id: "kd1535", primary_provider: "kodik", title: "Тетрадь смерти [ТВ]", title_en: "Death Note", year: 2006, shikimori_id: "1535", source_ids: { kodik: "1535" } }),
  card({ id: "al5158", primary_provider: "anilibria", title: "Тетрадь смерти", title_en: "Death Note", year: 2006, episodes_total: 37, source_ids: { anilibria: "5158" } }),
]);
assert(dn.length === 1, "Death Note al+kd collapses into one card");
assert(dn[0].id === "al5158", "AniLibria identity wins the merged card");
assert(dn[0].shikimori_id === "1535", "merged card keeps the Kodik shikimori_id");
assert(
  Boolean(dn[0].source_ids?.kodik && dn[0].source_ids?.anilibria),
  "merged card keeps both provider ids",
);

assert(
  dedupeCatalogCards([
    card({ id: "al432", primary_provider: "anilibria", title: "Токийский Гуль", title_en: "Tokyo Ghoul", year: 2014 }),
    card({ id: "kd22319", primary_provider: "kodik", title: "Токийский гуль [ТВ-1]", title_en: "Tokyo Ghoul", year: 2014, shikimori_id: "22319" }),
  ]).length === 1,
  "bare AL title ≡ Kodik [ТВ-1]",
);

// --- Must stay separate ---
assert(
  dedupeCatalogCards([
    card({ id: "kd1723", primary_provider: "kodik", title: "Кланнад", title_en: "Clannad", year: 2007, shikimori_id: "1723" }),
    card({ id: "kd2167", primary_provider: "kodik", title: "Кланнад [ТВ-1]", title_en: "Clannad", year: 2007, shikimori_id: "2167" }),
  ]).length === 2,
  "different shikimori_id never merge (Clannad movie vs TV)",
);
assert(
  dedupeCatalogCards([
    card({ id: "kd11012", primary_provider: "kodik", title: "Гинтама [ТВ-9]", title_en: "Gintama", year: 2017 }),
    card({ id: "kd37491", primary_provider: "kodik", title: "Гинтама [ТВ-8]", title_en: "Gintama", year: 2017 }),
  ]).length === 2,
  "different seasons of one franchise stay separate",
);
assert(
  dedupeCatalogCards([
    card({ id: "al9307", primary_provider: "anilibria", title: "Киберпанк: Бегущие по краю", title_en: "Cyberpunk: Edgerunners", year: 2022 }),
    card({ id: "al10364", primary_provider: "anilibria", title: "Киберпанк: Бегущие по краю 2", title_en: "Cyberpunk: Edgerunners 2", year: 2026 }),
  ]).length === 2,
  "Edgerunners S1 and S2 stay separate",
);
assert(
  dedupeCatalogCards([
    card({ id: "kd33950", primary_provider: "kodik", title: "Чёрный клевер OVA", title_en: "Black Clover", year: 2018 }),
    card({ id: "kd34572", primary_provider: "kodik", title: "Чёрный клевер [ТВ-1]", title_en: "Black Clover", year: 2017 }),
  ]).length === 2,
  "OVA is not merged into the TV series",
);
assert(
  dedupeCatalogCards([
    card({ id: "kd136", primary_provider: "kodik", title: "Охотник х Охотник [ТВ-1]", title_en: "Hunter x Hunter", year: 1999 }),
    card({ id: "ah647602", primary_provider: "alloha", title: "Охотник х Охотник", title_en: "Hunter x Hunter", year: 2011 }),
  ]).length === 2,
  "1999 vs 2011 remake stay separate (year gap)",
);
assert(
  dedupeCatalogCards([
    card({ id: "kd1", primary_provider: "kodik", title: "Берсерк", title_en: "Berserk" }),
    card({ id: "ah2", primary_provider: "alloha", title: "Берсерк", title_en: "Berserk" }),
  ]).length === 2,
  "no year and no episode count to agree on → keep both",
);
assert(
  dedupeCatalogCards([
    card({ id: "al1", primary_provider: "anilibria", title: "Фильм", title_en: "Same Title", year: 2020, episodes_total: 1, type: "MOVIE" }),
    card({ id: "kd2", primary_provider: "kodik", title: "Сериал", title_en: "Same Title", year: 2020, episodes_total: 12 }),
  ]).length === 2,
  "1-episode MOVIE vs 12-episode series stay separate",
);

// --- Real prod shapes: AniLibria lists 1 episode, providers use other type words ---
assert(
  dedupeCatalogCards([
    card({ id: "al5158", primary_provider: "anilibria", title: "Тетрадь смерти", title_en: "Death Note", year: 2006, episodes_total: 1, type: "TV" }),
    card({ id: "kd1535", primary_provider: "kodik", title: "Тетрадь смерти [ТВ]", title_en: "Death Note", year: 2006, episodes_total: 37, type: "ANIME-SERIAL", shikimori_id: "1535" }),
  ]).length === 1,
  "AL partial list (1 ep) + Kodik 37 eps + different type words → one card",
);
assert(
  dedupeCatalogCards([
    card({ id: "al432", primary_provider: "anilibria", title: "Токийский Гуль", title_en: "Tokyo Ghoul", episodes_total: 12 }),
    card({ id: "kd22319", primary_provider: "kodik", title: "Токийский гуль [ТВ-1]", title_en: "Tokyo Ghoul", year: 2014, episodes_total: 12, shikimori_id: "22319" }),
  ]).length === 1,
  "year known on one side only → still merges",
);
assert(
  dedupeCatalogCards([
    card({ id: "al1", primary_provider: "anilibria", title: "Кино", title_en: "Some Film", year: 2016, episodes_total: 1, type: "MOVIE" }),
    card({ id: "kd2", primary_provider: "kodik", title: "Сериал", title_en: "Some Film", year: 2016, episodes_total: 24, type: "anime-serial" }),
  ]).length === 2,
  "explicit movie vs series stays separate",
);

// AniLibria year = their release year («Тетрадь смерти»: AL 2017, Kodik 2006).
assert(
  dedupeCatalogCards([
    card({ id: "kd1535", primary_provider: "kodik", title: "Тетрадь смерти [ТВ]", title_en: "Death Note", year: 2006, episodes_total: 37, shikimori_id: "1535" }),
    card({ id: "al5158", primary_provider: "anilibria", title: "Тетрадь смерти", title_en: "Death Note", year: 2017 }),
  ]).length === 1,
  "AL year (their release) 2017 vs Kodik premiere 2006 → still one card",
);
assert(
  dedupeCatalogCards([
    card({ id: "kd136", primary_provider: "kodik", title: "Охотник х Охотник [ТВ-1]", title_en: "Hunter x Hunter", year: 1999 }),
    card({ id: "kd2011", primary_provider: "kodik", title: "Охотник х Охотник", title_en: "Hunter x Hunter", year: 2011 }),
  ]).length === 2,
  "remake gap still separates Kodik/Alloha cards",
);

// --- Order is stable, merged card sits at the first occurrence ---
const ordered = dedupeCatalogCards([
  card({ id: "a", primary_provider: "anilibria", title: "A", title_en: "Alpha Title", year: 2020, shikimori_id: "1" }),
  card({ id: "b", primary_provider: "kodik", title: "B", title_en: "Bravo Title", year: 2020, shikimori_id: "2" }),
  card({ id: "kd1", primary_provider: "kodik", title: "A [ТВ]", title_en: "Alpha Title", year: 2020, shikimori_id: "1" }),
]);
assert(ids(ordered).join() === "a,b", "stable order, duplicates dropped");
const already = [card({ id: "x", title_en: "X Title" }), card({ id: "y", title_en: "Y Title" })];
assert(dedupeCatalogCards(already) === already, "no duplicates → same array instance");

// --- Same RU title, different anime → disambiguate the label only ---
const labelled = tidyCatalogCards([
  card({ id: "al10290", primary_provider: "anilibria", title: "Ван-Пис", title_en: "One Piece", year: 1999, shikimori_id: "21", slug: "one-piece-al10290" }),
  card({ id: "kd466", primary_provider: "kodik", title: "Ван-Пис", title_en: "One Piece: Taose! Kaizoku Gyanzakku", year: 2003, shikimori_id: "466", slug: "one-piece-taose-kd466" }),
]);
assert(labelled.length === 2, "One Piece series and its OVA are separate cards");
assert(
  labelled[0].title !== labelled[1].title && labelled[1].title!.includes("Gyanzakku"),
  "colliding RU titles get an English suffix",
);
assert(labelled[1].slug === "one-piece-taose-kd466", "slug untouched by labelling");

// --- Season / kind parsing ---
assert(titleIdentity("Гинтама [ТВ-9]", "Gintama").season === 9, "bracket season");
assert(titleIdentity("Токийский Гуль", "Tokyo Ghoul").season === 1, "bare title = S1");
assert(titleIdentity("Cyberpunk: Edgerunners 2").season === 2, "trailing digit season");
assert(titleIdentity("Чёрный клевер OVA").kind === "ova", "OVA kind");
assert(titleIdentity("Mob Psycho 100").season === 1, "100 is part of the title");

// --- Existing bookmarks: every slug format still opens by its own provider id ---
// A merged-away card (kd1535) is only dropped from LISTS; /anime/<slug> and
// /watch/<slug>/<ep> parse the slug itself, never the catalog listing.
for (const [slug, source, id] of [
  ["death-note-kd1535", "kodik", "1535"],
  ["death-note-al5158", "anilibria", "5158"],
  ["hunter-x-hunter-ah647602", "alloha", "647602"],
  ["some-old-title-cl123456", "collaps", "123456"],
  ["old-vost-title-av777", "animevost", "777"],
  ["naruto-shippuuden-1735", "shikimori", "1735"],
] as const) {
  const parsed = parseCatalogSlug(slug);
  assert(
    parsed?.source === source && String(parsed.id) === id,
    `legacy slug still parses: ${slug}`,
  );
}

const keptSlug = dedupeCatalogCards([
  card({ id: "kd1535", primary_provider: "kodik", title: "Тетрадь смерти [ТВ]", title_en: "Death Note", year: 2006, shikimori_id: "1535", slug: "death-note-kd1535" }),
  card({ id: "al5158", primary_provider: "anilibria", title: "Тетрадь смерти", title_en: "Death Note", year: 2006, slug: "death-note-al5158" }),
]);
assert(keptSlug[0].slug === "death-note-al5158", "merged card keeps the canonical AL slug");
const solo = card({ id: "kd9", primary_provider: "kodik", title: "Один", title_en: "Solo Thing", year: 2020, slug: "solo-thing-kd9" });
assert(
  tidyCatalogCards([solo, card({ id: "kd10", primary_provider: "kodik", title: "Другой", title_en: "Other Thing", year: 2020, slug: "other-thing-kd10" })])[0].slug === "solo-thing-kd9",
  "unmerged cards keep their slug",
);

if (failed) {
  console.error(`\n${failed} invariant(s) failed`);
  process.exit(1);
}
console.log("\nall catalog-dedupe invariants ok");
