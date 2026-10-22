#!/usr/bin/env python3
"""Focused asserts for unified catalog dedupe (season identity across providers).

Run from services/anicli:
  python assert_catalog_dedupe.py
"""

from __future__ import annotations

import sys

from unified_catalog import _kodik_results_to_cards, _make_card, dedupe_cards

_failures = 0


def check(cond: bool, label: str) -> None:
    global _failures
    if cond:
        print(f"  ok   {label}")
    else:
        _failures += 1
        print(f"  FAIL {label}")


def by_source(cards: list[dict], provider: str, rid: object) -> dict | None:
    for card in cards:
        if (card.get("source_ids") or {}).get(provider) == rid:
            return card
    return None


def main() -> int:
    print("Cyberpunk: Edgerunners S2 (Kodik bare RU title) must not merge into AniLibria S1")
    al_s1 = _make_card(
        provider="anilibria",
        raw_id=9307,
        title="Киберпанк: Бегущие по краю",
        title_en="Cyberpunk: Edgerunners",
        year=2022,
    )
    kd_s2 = _make_card(
        provider="kodik",
        raw_id="61990",
        title="Киберпанк: Бегущие по краю",
        title_en="Cyberpunk: Edgerunners 2",
        shikimori_id="61990",
    )
    kd_s1 = _make_card(
        provider="kodik",
        raw_id="42310",
        title="Киберпанк: Бегущие по краю",
        title_en="Cyberpunk: Edgerunners",
        year=2022,
        shikimori_id="42310",
    )
    # Kodik year slices crawl newest-first, so S2 can arrive before S1.
    out = dedupe_cards([al_s1, kd_s2, kd_s1])
    s1 = by_source(out, "anilibria", 9307)
    s2 = by_source(out, "kodik", "61990")
    check(len(out) == 2, f"two cards (S1, S2), got {[c['id'] for c in out]}")
    check(s1 is not None and s1["source_ids"].get("kodik") == "42310", "S1 card = AniLibria + Kodik 42310")
    check(s1 is not None and s1.get("shikimori_id") == "42310", "S1 keeps shikimori 42310")
    check(s2 is not None and s2["id"] == "kd61990", "S2 stays its own kd61990 card")
    check(s2 is not None and "anilibria" not in s2["source_ids"], "S2 has no AniLibria S1 source")

    print("Bare S1 vs [ТВ-1] still merges")
    al = _make_card(provider="anilibria", raw_id=1, title="Ванпанчмен", title_en="One Punch Man", year=2015)
    kd = _make_card(provider="kodik", raw_id="30276", title="Ванпанчмен [ТВ-1]", title_en="One Punch Man", year=2015)
    check(len(dedupe_cards([al, kd])) == 1, "OPM S1 merges")

    print("Same season across providers still merges")
    al2 = _make_card(provider="anilibria", raw_id=2, title="Ванпанчмен 2", title_en="One Punch Man 2", year=2019)
    kd2 = _make_card(provider="kodik", raw_id="34134", title="Ванпанчмен [ТВ-2]", title_en="One Punch Man 2nd Season", year=2019)
    check(len(dedupe_cards([al2, kd2])) == 1, "OPM S2 merges")

    print("Kodik card takes the longest translation span (dub 3 eps, subs 10)")
    rows = [
        {"id": "serial-1", "shikimori_id": "61990", "title": "Киберпанк: Бегущие по краю [ТВ-2]",
         "title_orig": "Cyberpunk: Edgerunners 2", "last_episode": 3},
        {"id": "serial-2", "shikimori_id": "61990", "title": "Киберпанк: Бегущие по краю [ТВ-2]",
         "title_orig": "Cyberpunk: Edgerunners 2", "last_episode": 10},
    ]
    kd_cards = _kodik_results_to_cards(rows)
    check(len(kd_cards) == 1, "one card per shikimori id")
    check(kd_cards[0].get("episodes_total") == 10, f"episodes_total = 10, got {kd_cards[0].get('episodes_total')}")

    print("AniLibria picks its BEST Kodik row, not the first one (Tokyo Ghoul)")
    al_tg = _make_card(provider="anilibria", raw_id=432, title="Токийский Гуль", title_en="Tokyo Ghoul",
                       year=2014, episodes_total=12, media_type="TV")
    kd_other = _make_card(provider="kodik", raw_id="30458", title="Токийский гуль", title_en="Tokyo Ghoul",
                          year=2015, episodes_total=3, shikimori_id="30458")
    kd_tg1 = _make_card(provider="kodik", raw_id="22319", title="Токийский гуль [ТВ-1]", title_en="Tokyo Ghoul",
                        year=2014, episodes_total=12, shikimori_id="22319")
    # The wrong row arrives first, exactly like the Kodik year-slice crawl.
    out = dedupe_cards([al_tg, kd_other, kd_tg1])
    tg = by_source(out, "anilibria", 432)
    check(tg is not None and tg.get("shikimori_id") == "22319", "AL 432 takes shikimori 22319")
    check(tg is not None and tg["source_ids"].get("kodik") == "22319", "AL 432 + Kodik 22319")
    check(by_source(out, "kodik", "30458") is not None and by_source(out, "kodik", "30458")["id"] == "kd30458",
          "Kodik 30458 stays its own card")
    check(len(out) == 2, f"two cards, got {[c['id'] for c in out]}")

    print("Plain AniLibria card prefers the series row over an ONA/OVA row (Monster Musume)")
    al_mm = _make_card(provider="anilibria", raw_id=809, title="Повседневная Жизнь с Девушкой-Монстром",
                       title_en="Monster Musume no Iru Nichijou", year=2015, episodes_total=14)
    kd_ona = _make_card(provider="kodik", raw_id="31121", title="Повседневная жизнь с девушкой-монстром ONA",
                        title_en="Monster Musume no Iru Nichijou", year=2015, episodes_total=14, shikimori_id="31121")
    kd_tv = _make_card(provider="kodik", raw_id="30307", title="Повседневная жизнь с девушками-монстрами",
                       title_en="Monster Musume no Iru Nichijou", year=2015, episodes_total=14, shikimori_id="30307")
    out = dedupe_cards([al_mm, kd_ona, kd_tv])
    mm = by_source(out, "anilibria", 809)
    check(mm is not None and mm.get("shikimori_id") == "30307", "AL 809 takes the TV row 30307, not the ONA")

    print("One AniLibria card never swallows two Kodik cours")
    al_re = _make_card(provider="anilibria", raw_id=6089, title="Токийский Гуль: Перерождение",
                       title_en="Tokyo Ghoul:re", year=2018, episodes_total=24)
    kd_re1 = _make_card(provider="kodik", raw_id="36511", title="Токийский гуль: Перерождение",
                        title_en="Tokyo Ghoul:re", year=2018, episodes_total=12, shikimori_id="36511")
    kd_re2 = _make_card(provider="kodik", raw_id="37799", title="Токийский гуль: Перерождение [ТВ-2]",
                        title_en="Tokyo Ghoul:Re", year=2018, episodes_total=12, shikimori_id="37799")
    out = dedupe_cards([al_re, kd_re1, kd_re2])
    check(sum(1 for c in out if "anilibria" in c["source_ids"]) == 1, "only one card carries AniLibria")
    check(len(out) == 2, f"two cards, got {[c['id'] for c in out]}")

    if _failures:
        print(f"{_failures} failure(s)")
        return 1
    print("all ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
