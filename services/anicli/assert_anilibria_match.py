#!/usr/bin/env python3
"""Focused asserts for AniLibria franchise TV↔movie matching.

Run from services/anicli:
  python assert_anilibria_match.py
"""

from __future__ import annotations

import sys
from typing import Any, Optional

from fallbacks import (
    MIN_TITLE_MATCH_SCORE,
    _seasons_compatible,
    _season_hint,
    _title_match_score,
    anilibria_match_score,
    best_title_score,
    pick_anilibria_search_item,
)


class _Hit:
    def __init__(self, data: dict[str, Any]) -> None:
        self.data = data


def _al(
    *,
    main: str,
    english: Optional[str] = None,
    type_value: str = "TV",
    year: Optional[int] = None,
    episodes: int = 12,
) -> dict[str, Any]:
    return {
        "name": {"main": main, "english": english},
        "type": {"value": type_value},
        "year": year,
        "episodes_total": episodes,
        "episodes_count": episodes,
    }


def _score(data: dict[str, Any], title: str, title_en: Optional[str] = None, **kw: Any) -> int:
    return anilibria_match_score(data, title, title_en, **kw)


def _pick(
    items: list[dict[str, Any]],
    title: str,
    title_en: Optional[str] = None,
    **kw: Any,
) -> tuple[Optional[dict[str, Any]], int]:
    hit, sc = pick_anilibria_search_item(
        [_Hit(d) for d in items], title, title_en, **kw
    )
    return (hit.data if hit is not None else None), sc


def main() -> int:
    failures: list[str] = []

    def check(name: str, cond: bool, detail: str = "") -> None:
        if cond:
            print(f"  ok  {name}")
        else:
            msg = f"FAIL {name}" + (f" — {detail}" if detail else "")
            print(f"  {msg}")
            failures.append(msg)

    print("Hell's Paradise strict title (must not match Helluva Boss)")
    hell_paradise = _al(main="Адский рай", english="Hell's Paradise", episodes=13, year=2023)
    helluva = _al(main="Адский босс", english="Helluva Boss", type_value="TV", episodes=8)
    check(
        "paradise vs helluva title score < min",
        best_title_score(
            ["Адский босс", "Helluva Boss"], "Адский рай", "Hell's Paradise"
        )
        < MIN_TITLE_MATCH_SCORE,
    )
    check(
        "paradise self-match accepted",
        _score(hell_paradise, "Адский рай", "Hell's Paradise", kind="tv", year=2023)
        >= MIN_TITLE_MATCH_SCORE,
    )
    picked, sc = _pick(
        [helluva, hell_paradise],
        "Адский рай",
        "Hell's Paradise",
        kind="tv",
        year=2023,
    )
    check(
        "pick paradise not helluva",
        picked is hell_paradise and sc >= MIN_TITLE_MATCH_SCORE,
        f"picked={picked and picked['name']['main']!r} sc={sc}",
    )

    print("Evangelion TV must not pick Rebuild movies")
    nge = _al(
        main="Евангелион",
        english="Neon Genesis Evangelion",
        type_value="TV",
        year=1995,
        episodes=26,
    )
    rebuild = _al(
        main="Евангелион 2.22 Ты (не) пройдешь",
        english="Evangelion: 2.22 You Can (Not) Advance",
        type_value="MOVIE",
        year=2009,
        episodes=1,
    )
    rebuild_only = _al(
        main="Евангелион 3.0+1.01",
        english="Evangelion: 3.0+1.01 Thrice Upon a Time",
        type_value="MOVIE",
        year=2021,
        episodes=1,
    )
    check(
        "rebuild rejected for kind=tv",
        _score(rebuild, "Евангелион", "Neon Genesis Evangelion", kind="tv", year=1995)
        < 0,
    )
    check(
        "rebuild rejected without kind (substring franchise)",
        _score(rebuild_only, "Евангелион", "Neon Genesis Evangelion", episode=1) < 0,
    )
    picked, sc = _pick(
        [rebuild, rebuild_only, nge],
        "Евангелион",
        "Neon Genesis Evangelion",
        kind="tv",
        year=1995,
        episode=1,
    )
    check(
        "pick NGE TV over Rebuild",
        picked is nge,
        f"picked={picked and picked['name']['main']!r} sc={sc}",
    )
    picked, sc = _pick(
        [rebuild, rebuild_only],
        "Евангелион",
        "Neon Genesis Evangelion",
        kind="tv",
        year=1995,
    )
    check(
        "no AL TV: reject all Rebuild (fall through)",
        picked is None,
        f"picked={picked} sc={sc}",
    )

    print("Naruto / Fate / SAO franchise films")
    naruto_tv = _al(main="Наруто", english="Naruto", type_value="TV", year=2002, episodes=220)
    naruto_movie = _al(
        main="Наруто: Последний фильм",
        english="The Last: Naruto the Movie",
        type_value="MOVIE",
        year=2014,
        episodes=1,
    )
    check(
        "Naruto movie rejected for TV",
        _score(naruto_movie, "Наруто", "Naruto", kind="tv", year=2002) < 0,
    )
    picked, _ = _pick(
        [naruto_movie, naruto_tv], "Наруто", "Naruto", kind="tv", year=2002, episode=1
    )
    check("pick Naruto TV", picked is naruto_tv)

    fate_tv = _al(
        main="Судьба: Ночь схватки",
        english="Fate/stay night",
        type_value="TV",
        year=2006,
        episodes=24,
    )
    fate_hf = _al(
        main="Судьба: Ночь схватки — Рассвет небес I",
        english="Fate/stay night: Heaven's Feel I. Presage Flower",
        type_value="MOVIE",
        year=2017,
        episodes=1,
    )
    check(
        "Fate HF film rejected for TV",
        _score(fate_hf, "Судьба: Ночь схватки", "Fate/stay night", kind="tv", year=2006)
        < 0,
    )
    picked, _ = _pick(
        [fate_hf, fate_tv],
        "Судьба: Ночь схватки",
        "Fate/stay night",
        kind="tv",
        year=2006,
    )
    check("pick Fate TV", picked is fate_tv)

    sao_tv = _al(
        main="Мастера Меча Онлайн",
        english="Sword Art Online",
        type_value="TV",
        year=2012,
        episodes=25,
    )
    sao_os = _al(
        main="Мастера Меча Онлайн: Порядковый ранг",
        english="Sword Art Online: Ordinal Scale",
        type_value="MOVIE",
        year=2017,
        episodes=1,
    )
    check(
        "SAO Ordinal Scale rejected for TV",
        _score(
            sao_os, "Мастера Меча Онлайн", "Sword Art Online", kind="tv", year=2012
        )
        < 0,
    )
    picked, _ = _pick(
        [sao_os, sao_tv],
        "Мастера Меча Онлайн",
        "Sword Art Online",
        kind="tv",
        year=2012,
        episode=1,
    )
    check("pick SAO TV", picked is sao_tv)

    print("OVA pack / single-ep vs multi-ep TV")
    ova_pack = _al(
        main="Наруто",
        english="Naruto",
        type_value="OVA",
        year=2002,
        episodes=1,
    )
    check(
        "1-ep OVA rejected for kind=tv",
        _score(ova_pack, "Наруто", "Naruto", kind="tv", episode=1) < 0,
    )
    check(
        "eps_count=1 TV-typed rejected for kind=tv",
        _score(
            _al(main="Наруто", english="Naruto", type_value="TV", episodes=1),
            "Наруто",
            "Naruto",
            kind="tv",
            episode=1,
        )
        < 0,
    )
    check(
        "episode 5 cannot use 1-ep catalog",
        _score(naruto_movie, "Наруто", "Naruto", kind="tv", episode=5) < 0,
    )

    print("Movie query must still match movies")
    check(
        "movie query accepts Ordinal Scale",
        _score(
            sao_os,
            "Мастера Меча Онлайн: Порядковый ранг",
            "Sword Art Online: Ordinal Scale",
            kind="movie",
            year=2017,
            episode=1,
        )
        >= MIN_TITLE_MATCH_SCORE,
    )
    check(
        "movie query rejects SAO TV",
        _score(
            sao_tv,
            "Sword Art Online: Ordinal Scale",
            "Sword Art Online: Ordinal Scale",
            kind="movie",
            year=2017,
        )
        < 0,
    )
    rebuild_q = _score(
        rebuild,
        "Евангелион 2.22 Ты (не) пройдешь",
        "Evangelion: 2.22 You Can (Not) Advance",
        kind="movie",
        year=2009,
    )
    check(
        "Rebuild movie query accepts Rebuild",
        rebuild_q >= MIN_TITLE_MATCH_SCORE,
        f"sc={rebuild_q}",
    )

    print("Prefer longer TV catalog when both are TV")
    short = _al(main="One Piece", english="One Piece", type_value="TV", episodes=2)
    long = _al(main="One Piece", english="One Piece", type_value="TV", episodes=1000)
    picked, _ = _pick(
        [short, long], "One Piece", "One Piece", kind="tv", episode=1
    )
    check("prefer 1000-ep over 2-ep teaser", picked is long)

    print("Cyberpunk: Edgerunners 2 must not latch onto S1 (AniLibria 9307)")
    edgerunners_s1 = _al(
        main="Киберпанк: Бегущие по краю",
        english="Cyberpunk: Edgerunners",
        type_value="ONA",
        year=2022,
        episodes=10,
    )
    edgerunners_s2 = _al(
        main="Киберпанк: Бегущие по краю 2",
        english="Cyberpunk: Edgerunners 2",
        type_value="ONA",
        year=2026,
        episodes=10,
    )
    check(
        "S2 query rejects bare S1 title",
        _score(
            edgerunners_s1,
            "Киберпанк: Бегущие по краю 2",
            "Cyberpunk: Edgerunners 2",
            kind="ona",
            year=2026,
            episode=1,
        )
        < 0,
    )
    check(
        "S2 query accepts S2 catalog when present",
        _score(
            edgerunners_s2,
            "Киберпанк: Бегущие по краю 2",
            "Cyberpunk: Edgerunners 2",
            kind="ona",
            year=2026,
            episode=1,
        )
        >= MIN_TITLE_MATCH_SCORE,
    )
    picked_cp, sc_cp = _pick(
        [edgerunners_s1],
        "Киберпанк: Бегущие по краю 2",
        "Cyberpunk: Edgerunners 2",
        kind="ona",
        year=2026,
        episode=1,
    )
    check(
        "no AL hit when catalog only has Edgerunners S1",
        picked_cp is None,
        f"picked={picked_cp and picked_cp['name']['main']!r} sc={sc_cp}",
    )
    check(
        "S1 query still accepts S1",
        _score(
            edgerunners_s1,
            "Киберпанк: Бегущие по краю",
            "Cyberpunk: Edgerunners",
            kind="ona",
            year=2022,
            episode=1,
        )
        >= MIN_TITLE_MATCH_SCORE,
    )
    check(
        "S1 query rejects explicit S2 catalog (inverse of 0de2f45)",
        _score(
            edgerunners_s2,
            "Киберпанк: Бегущие по краю",
            "Cyberpunk: Edgerunners",
            kind="ona",
            year=2022,
            episode=1,
        )
        < 0,
    )
    check(
        "bare S1 title score rejects S2 candidate (Kodik soft-match path)",
        _title_match_score(
            "Cyberpunk: Edgerunners 2",
            "Cyberpunk: Edgerunners",
            None,
        )
        < 0,
    )
    check(
        "best_title_score S1 needle vs S2-only list below min",
        best_title_score(
            ["Cyberpunk: Edgerunners 2", "Киберпанк: Бегущие по краю 2"],
            "Киберпанк: Бегущие по краю",
            "Cyberpunk: Edgerunners",
        )
        < MIN_TITLE_MATCH_SCORE,
    )
    check(
        "Kodik [ТВ-2] parses as season 2",
        _season_hint("Киберпанк: Бегущие по краю [ТВ-2]") == 2,
    )
    check(
        "seasons_compatible: bare≡1 rejects 2",
        (not _seasons_compatible(None, 2)) and _seasons_compatible(None, None),
    )
    check(
        "seasons_compatible: S2 rejects bare",
        (not _seasons_compatible(2, None)) and _seasons_compatible(2, 2),
    )

    print("Mushoku Tensei III must not latch onto unrelated reincarnation / mushoku titles")
    kizoku = _al(
        main="Реинкарнация аристократа: Благословенный с рождения величайшей силой",
        english="Kizoku Tensei: Megumareta Umare kara Saikyou no Chikara wo Eru",
        type_value="TV",
        year=2026,
        episodes=12,
    )
    mushoku_no = _al(
        main="Бесклассовый герой: Да мне всё равно не нужны эти ваши умения",
        english="Mushoku no Eiyuu: Betsu ni Skill Nanka Iranakatta n da ga",
        type_value="TV",
        year=2025,
        episodes=12,
    )
    mushoku_q = "Реинкарнация безработного [ТВ-3]"
    mushoku_en = "Mushoku Tensei III: Isekai Ittara Honki Dasu"
    check(
        "kizoku rejected despite year=2026 TV bonuses",
        _score(kizoku, mushoku_q, mushoku_en, kind="tv", year=2026, episode=1) < 0,
    )
    check(
        "mushoku no eiyuu rejected for Mushoku Tensei query",
        _score(mushoku_no, mushoku_q, mushoku_en, kind="tv", year=2025, episode=1)
        < 0,
    )
    picked, sc = _pick(
        [kizoku, mushoku_no],
        mushoku_q,
        mushoku_en,
        kind="tv",
        year=2026,
        episode=1,
    )
    check(
        "no AL hit when catalog lacks real Mushoku",
        picked is None,
        f"picked={picked and picked['name']['main']!r} sc={sc}",
    )

    if failures:
        print(f"\n{len(failures)} failure(s)")
        return 1
    print("\nAll asserts passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
