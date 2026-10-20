/**
 * Invariant checks for franchise cour/part matching.
 * Usage (from apps/web): npx tsx scripts/check-franchise-cour.ts
 */
import {
  explicitPartNum,
  isFranchiseSeasonCard,
  normalizeTitleKey,
  partNum,
  preferFranchisePeer,
  sameAnime,
  seasonNum,
  sharesFranchiseIdentity,
} from "../src/lib/anime/franchise-cour";
import { catalogWorkMalId } from "../src/lib/catalog/aliases";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function key(s: string) {
  return normalizeTitleKey(s);
}

// --- part / season parsing ---
assert(partNum(key("Mushoku Tensei: Jobless Reincarnation Part 2")) === 2, "EN Part 2");
assert(partNum(key("Реинкарнация безработного часть 2")) === 2, "RU часть 2");
assert(partNum(key("Spy x Family 2nd Cour")) === 2, "2nd Cour");
assert(partNum(key("Attack on Titan Final Season Part II")) === 2, "Part II roman");
assert(partNum(key("Mushoku Tensei II")) === 1, "roman season alone is not a cour");
assert(seasonNum(key("Mushoku Tensei II")) === 2, "roman II → season 2");
assert(seasonNum(key("Mushoku Tensei Part II")) === 1, "Part II is not season 2");
assert(seasonNum(key("Spy x Family Season 2 Part 2")) === 2, "Season 2 Part 2 → season 2");
assert(partNum(key("Spy x Family Season 2 Part 2")) === 2, "Season 2 Part 2 → part 2");
assert(seasonNum(key("Cyberpunk: Edgerunners 2")) === 2, "Edgerunners 2 trailing → season 2");
assert(seasonNum(key("Киберпанк: Бегущие по краю 2")) === 2, "Edgerunners RU 2 → season 2");
assert(seasonNum(key("Cyberpunk: Edgerunners")) === 1, "Edgerunners S1 bare → season 1");
assert(seasonNum(key("Cyberpunk: Edgerunners [ТВ-2]")) === 2, "Edgerunners [ТВ-2] → season 2");
assert(
  !sameAnime(
    {
      id: "42310",
      name: "Cyberpunk: Edgerunners",
      russian: "Киберпанк: Бегущие по краю",
      kind: "ona",
    },
    {
      id: "61990",
      name: "Cyberpunk: Edgerunners 2",
      russian: "Киберпанк: Бегущие по краю 2",
      kind: "ona",
    },
  ),
  "Edgerunners S1 ≠ S2",
);
assert(
  explicitPartNum([key("Shingeki no Kyojin"), key("Атака титанов: Финальный сезон. Часть 2")]) === 2,
  "explicit part from RU when EN bare",
);

// --- sameAnime must not collapse cours ---
const mushokuP1 = {
  id: "kd39535",
  name: "Mushoku Tensei: Jobless Reincarnation",
  russian: "Реинкарнация безработного",
  kind: "tv",
};
const mushokuP2 = {
  id: "kd45576",
  name: "Mushoku Tensei: Jobless Reincarnation",
  russian: "Реинкарнация безработного. Часть 2",
  kind: "tv",
};
assert(!sameAnime(mushokuP1, mushokuP2), "Mushoku P1 ≠ P2 (shared EN)");

const aotP1 = {
  id: "a1",
  name: "Shingeki no Kyojin: The Final Season",
  russian: "Атака титанов: Финальный сезон",
  kind: "tv",
};
const aotP2 = {
  id: "a2",
  name: "Shingeki no Kyojin: The Final Season Part 2",
  russian: "Атака титанов: Финальный сезон. Часть 2",
  kind: "tv",
};
assert(!sameAnime(aotP1, aotP2), "AoT Final Season ≠ Part 2");

const spyP1 = {
  id: "s1",
  name: "Spy x Family",
  russian: "Семья шпиона",
  kind: "tv",
};
const spyP2 = {
  id: "s2",
  name: "Spy x Family Part 2",
  russian: "Семья шпиона. Часть 2",
  kind: "tv",
};
assert(!sameAnime(spyP1, spyP2), "Spy x Family ≠ Part 2");

const jjkS2 = {
  id: "j1",
  name: "Jujutsu Kaisen 2nd Season",
  russian: "Магическая битва 2",
  kind: "tv",
};
const jjkS1 = {
  id: "j0",
  name: "Jujutsu Kaisen",
  russian: "Магическая битва",
  kind: "tv",
};
assert(!sameAnime(jjkS1, jjkS2), "JJK S1 ≠ S2");

// --- episode threshold: keep ~10–13, drop tiny promos ---
assert(
  isFranchiseSeasonCard({
    id: "kd1",
    name: "Spy x Family Part 2",
    russian: "Семья шпиона. Часть 2",
    kind: "tv",
    episodes: 12,
    status: "released",
  }),
  "12-ep cour kept",
);
assert(
  isFranchiseSeasonCard({
    id: "kd2",
    name: "Some Title Part 2",
    russian: "Тайтл часть 2",
    kind: "tv",
    episodes: 10,
    status: "released",
  }),
  "10-ep cour kept",
);
assert(
  !isFranchiseSeasonCard({
    id: "kd3",
    name: "Tiny Promo TV",
    russian: "Промо",
    kind: "tv",
    episodes: 5,
    status: "released",
  }),
  "5-ep promo dropped",
);
assert(
  !isFranchiseSeasonCard({
    id: "kd4",
    name: "Movie Title",
    russian: "Фильм",
    kind: "movie",
    episodes: 1,
    status: "released",
  }),
  "movie excluded",
);

// --- Franchise identity: One Piece seasons vs crossover pollution ---
const onePiece = {
  id: "al10290",
  name: "One Piece",
  russian: "Ван-Пис",
  kind: "tv",
};
assert(
  sharesFranchiseIdentity(onePiece, {
    id: "60108",
    name: "One Piece: Gyojin Tou-hen",
    russian: "Ван-Пис: Остров Рыболюдей",
    kind: "tv",
  }),
  "One Piece ↔ Gyojin Tou-hen (same franchise)",
);
assert(
  !sharesFranchiseIdentity(onePiece, {
    id: "813",
    name: "Dragon Ball Z",
    russian: "Драконий жемчуг Зет",
    kind: "tv",
  }),
  "One Piece ↛ Dragon Ball Z (crossover character link)",
);
assert(
  !sharesFranchiseIdentity(onePiece, {
    id: "10033",
    name: "Toriko",
    russian: "Торико",
    kind: "tv",
  }),
  "One Piece ↛ Toriko (crossover character link)",
);
assert(
  sharesFranchiseIdentity(
    { id: "kd20", name: "Naruto", russian: "Наруто", kind: "tv" },
    {
      id: "al413",
      name: "Naruto Shippuuden",
      russian: "Наруто Ураганные хроники",
      kind: "tv",
    },
  ),
  "Naruto ↔ Shippuuden still share identity",
);

// --- catalog dedupe: AniLibria beats Alloha stub on same work ---
assert(
  preferFranchisePeer(
    { id: "ah382731", episodes: 58 },
    { id: "al10290", episodes: 12 },
  ),
  "One Piece: al10290 wins over ah382731 (rank, not 58>12 stub)",
);
assert(
  !preferFranchisePeer(
    { id: "al10290", episodes: 12 },
    { id: "ah382731", episodes: 58 },
  ),
  "One Piece: ah382731 must not beat al10290",
);
assert(
  catalogWorkMalId({ id: "al10290" }) === "21",
  "al10290 maps to Shikimori 21 via ID_CANONICAL",
);
assert(
  catalogWorkMalId({ id: "kd21", malId: "21" }) === "21",
  "kd21 malId preserved",
);

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\nAll franchise cour invariants passed.");
