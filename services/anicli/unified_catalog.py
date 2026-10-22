"""
Unified ChetMedia catalog: merge AniLibria + Alloha + Kodik,
dedupe, and cache in-memory + disk.

Browse coverage:
  - AniLibria: ongoing + ALL catalog pages (meta ~1853 / 38×50)
  - Alloha: paginated list=anime (+ serial/movie filtered to category Аниме)
    when ALLOHA_TOKEN is set. Public list endpoints often hard-cap (~500);
    crawl paginates to exhaustion so a fuller token can reach ~15k if API allows.
  - Kodik: /list year slices + classic title seeds when token/DNS works
  - Collaps: removed (dead); legacy -cl slugs soft-resolve by title

Dedup keys (first match wins merge):
  1. shikimori_id / mal_id when present
  2. kinopoisk_id
  3. normalized title (+ year when both sides have a year)

Canonical slug id prefix priority:
  anilibria (-al) > alloha (-ah) > kodik (-kd) > collaps (-cl)
  Legacy -av slugs soft-resolve by title hint (AnimeVost removed).
"""

from __future__ import annotations

import json
import math
import re
import string
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from fallbacks import (
    alloha_token,
    kodik_token,
    kodik_item_episodes_total,
    _http_json,
    _kodik_api_get,
    ALLOHA_API,
)

CACHE_TTL_SEC = 45 * 60
CACHE_SCHEMA = 5  # AniLibria picks its best Kodik/Alloha match (not first-come)
PAGE_SIZE_DEFAULT = 36
ANILIBRIA_PAGE_LIMIT = 50
ANILIBRIA_MAX_PAGES = 80  # safety; API reports ~38 for 1853 titles
KODIK_LIST_LIMIT = 100
KODIK_YEAR_START = 1980
KODIK_MAX_PAGES_PER_YEAR = 60
KODIK_MAX_PAGES_FALLBACK = 400  # unfiltered /list if year slices empty
KODIK_BROWSE_LIMIT = 25000
ALLOHA_MAX_PAGES = 600  # 30×600 ≈ 18k headroom toward ~15k dump
ALLOHA_YEAR_START = 1980
FETCH_WORKERS = 8

VALID_SORTS = frozenset({"rating", "year", "episodes", "title", "popular"})
VALID_ORDERS = frozenset({"asc", "desc"})

KODIK_CLASSIC_SEEDS = (
    "Death Note",
    "Тетрадь смерти",
    "Evangelion",
    "Евангелион",
    "Cowboy Bebop",
    "Ковбой Бибоп",
    "Steins Gate",
    "Steins;Gate",
    "Врата Штейна",
    "Fullmetal Alchemist",
    "Стальной алхимик",
    "Naruto",
    "Наруто",
    "Naruto Shippuuden",
    "Naruto Shippuden",
    "Наруто Ураганные хроники",
    "Наруто: Ураганные хроники",
    "Boruto",
    "Боруто",
    "One Piece",
    "Ван Пис",
    "Ван-Пис",
    "Bleach",
    "Блич",
    "Monster",
    "Монстр",
    "Akira",
    "Акира",
    "Ghost in the Shell",
    "Призрак в доспехах",
    "Hunter x Hunter",
    "Code Geass",
    "Fairy Tail",
    "Dragon Ball",
    "Sailor Moon",
    # One Punch Man — year-slice crawl can miss classics; AL title lacks [ТВ-N]
    # so merge depends on seeds + season-normalized title keys.
    "One Punch Man",
    "One-Punch Man",
    "Ванпанчмен",
    "Ванпачмен",
    "Attack on Titan",
    "Shingeki no Kyojin",
    "Атака титанов",
    "Jujutsu Kaisen",
    "Магическая битва",
    "Demon Slayer",
    "Kimetsu no Yaiba",
    "Клинок, рассекающий демонов",
    "Spy x Family",
    "Семья шпиона",
    "Chainsaw Man",
    "Человек-бензопила",
    "Mob Psycho",
    "Моб Психо",
    "Vinland Saga",
    "Сага о Винланде",
)

# Authoritative Shikimori IDs for classics often missed by year-slice caps / title drift.
KODIK_CLASSIC_SHIKI_IDS = (
    30276,  # One Punch Man S1
    34134,  # One Punch Man S2
    52807,  # One Punch Man S3
    31704,  # One Punch Man: Road to Hero
    1535,  # Death Note
    30,  # Evangelion
    1,  # Cowboy Bebop
    9253,  # Steins;Gate
    5114,  # Fullmetal Alchemist: Brotherhood
    20,  # Naruto
    1735,  # Naruto Shippuuden (merge onto AL; incomplete Shiki row suppressed in web)
    34566,  # Boruto: Naruto Next Generations
    21,  # One Piece
    269,  # Bleach
    19,  # Monster
    16498,  # Attack on Titan
    40748,  # Jujutsu Kaisen
    38000,  # Demon Slayer
    50265,  # Spy x Family
    44511,  # Chainsaw Man
)

_DISK_CACHE_PATH = Path(__file__).with_name("catalog_cache.json")

_PROVIDER_RANK = {
    "anilibria": 0,
    "alloha": 1,
    "kodik": 2,
    "collaps": 3,
    # Legacy slug support only — never crawled as a source.
    "animevost": 9,
}

_PREFIX = {
    "anilibria": "al",
    "alloha": "ah",
    "kodik": "kd",
    "collaps": "cl",
    "animevost": "av",
}

_cache_lock = threading.Lock()
_browse_cache: dict[str, Any] = {"built_at": 0.0, "items": [], "meta": {}}
_lookup_index: dict[str, dict[str, Any]] = {}  # "alloha:123" -> card
_refresh_lock = threading.Lock()
_build_lock = threading.Lock()
_refresh_thread: Optional[threading.Thread] = None
_disk_loaded = False


def _strip_brackets(text: str) -> str:
    return re.sub(r"\[[^\]]*\]", " ", text or "").strip()



_PUNCT_RE = re.compile(r"[^\w\s]+", re.UNICODE)
_SPACE_RE = re.compile(r"\s+")

# Light romanization / alias fold for fuzzy RU/EN matching
_TRANS = str.maketrans(
    {
        "ё": "е",
        "й": "и",
        "ъ": "",
        "ь": "",
    }
)


def _season_num_from_bracket(bit: str) -> Optional[int]:
    """Parse [ТВ-2] / [TV-1] / [OVA] → season number (OVA/ONA → None)."""
    inner = bit.strip("[]").lower().translate(_TRANS)
    if re.search(r"\b(?:ova|ona)\b", inner):
        return None
    m = re.search(r"(\d+)", inner)
    if m:
        try:
            return int(m.group(1))
        except ValueError:
            return None
    if re.search(r"\b(?:тв|tv)\b", inner):
        return 1
    return None


def _title_key_parts(title: str) -> tuple[list[str], Optional[int]]:
    """Normalized title tokens plus the season number they encode (None = bare)."""
    # Preserve season identity across catalogs:
    #   "Ванпанчмен" ≈ "Ванпанчмен [ТВ-1]"  (S1 / bare — no suffix)
    #   "Ванпанчмен 2" ≈ "Ванпанчмен [ТВ-2]" (suffix " 2")
    # Bare [ТВ]/[TV] without a digit counts as season 1.
    season_bits = re.findall(
        r"\[(?:\s*(?:тв|tv|ova|ona)\s*[-\s]?\d*\s*)\]",
        title,
        flags=re.IGNORECASE,
    )
    season_num: Optional[int] = None
    for bit in season_bits:
        parsed = _season_num_from_bracket(bit)
        if parsed is not None:
            season_num = parsed
            break

    t = _strip_brackets(title).lower().translate(_TRANS)
    t = t.replace("season", "s").replace("сезон", "s")
    # "2nd season" / "tv 2" left in free text → trailing season digit
    t = re.sub(r"\b(?:тв|tv|s)\s*[-\s]?(\d+)\b", r" \1 ", t)
    t = re.sub(r"\b(\d+)(?:st|nd|rd|th)?\s*s\b", r" \1 ", t)
    t = _PUNCT_RE.sub(" ", t)
    t = _SPACE_RE.sub(" ", t).strip()
    # Drop ultra-common filler tokens that differ across catalogs
    parts = [p for p in t.split() if p not in {"tv", "ova", "ona", "movie", "film", "the", "a", "an"}]

    # If brackets didn't yield a season but the last token is a small digit, treat
    # it as the season number (AniLibria "Ванпанчмен 2"). Keep larger numbers
    # (Mob Psycho 100, Code 7 edge cases stay in the title).
    if season_num is None and parts and re.fullmatch(r"[2-9]", parts[-1]):
        season_num = int(parts[-1])
        parts = parts[:-1]
    return parts, season_num


def normalize_title_key(title: Optional[str], year: Optional[int] = None) -> str:
    if not title:
        return ""
    parts, season_num = _title_key_parts(title)
    key = " ".join(parts)
    # Season 1 ≡ bare title (Kodik [ТВ-1] must merge with AniLibria "Ванпанчмен").
    if season_num is not None and season_num >= 2:
        key = f"{key} {season_num}".strip()
    key = _SPACE_RE.sub(" ", key).strip()
    if year:
        key = f"{key}|{year}"
    return key


def _index_keys(card: dict[str, Any]) -> list[str]:
    keys: list[str] = []
    if card.get("shikimori_id"):
        keys.append(f"shiki:{card['shikimori_id']}")
    if card.get("mal_id"):
        keys.append(f"mal:{card['mal_id']}")
    if card.get("kinopoisk_id"):
        keys.append(f"kp:{card['kinopoisk_id']}")

    year = card.get("year")
    seen_title: set[str] = set()
    for t in (card.get("title_en"), card.get("title")):
        if not t:
            continue
        # Always index yearless keys so AL (year set) can merge Kodik rows that
        # omit year. Remakes with the same bare title are rejected in _should_merge
        # when both years are present and differ by >1.
        k0 = normalize_title_key(t, None)
        if k0 and k0 not in seen_title:
            seen_title.add(k0)
            keys.append(f"title:{k0}")
        if year:
            k1 = normalize_title_key(t, year)
            if k1 and k1 not in seen_title:
                seen_title.add(k1)
                keys.append(f"title:{k1}")
    return keys


def _normalize_genres(*sources: Any) -> list[str]:
    """Flatten genre strings / AniLibria objects into unique display labels."""
    out: list[str] = []
    seen: set[str] = set()

    def push(label: Any) -> None:
        if label is None:
            return
        text = str(label).strip()
        if not text:
            return
        key = text.lower()
        if key in seen:
            return
        seen.add(key)
        out.append(text)

    for src in sources:
        if src is None or src == "":
            continue
        if isinstance(src, str):
            for part in re.split(r"[,;/|]+", src):
                push(part)
            continue
        if isinstance(src, dict):
            push(src.get("name") or src.get("title") or src.get("russian"))
            continue
        if isinstance(src, (list, tuple, set)):
            for item in src:
                if isinstance(item, dict):
                    push(item.get("name") or item.get("title") or item.get("russian"))
                else:
                    push(item)
            continue
        push(src)
    return out


def _float_or_none(value: Any) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if n != n:  # NaN
        return None
    return n


def _int_or_none(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def _kodik_enrichment(md: dict[str, Any]) -> tuple[list[str], Optional[float], Optional[int]]:
    genres = _normalize_genres(
        md.get("anime_genres"),
        md.get("genres"),
        md.get("all_genres"),
    )
    score = (
        _float_or_none(md.get("shikimori_rating"))
        or _float_or_none(md.get("kinopoisk_rating"))
        or _float_or_none(md.get("imdb_rating"))
    )
    popularity = _int_or_none(md.get("shikimori_votes") or md.get("kinopoisk_votes"))
    return genres, score, popularity


def _anilibria_enrichment(raw: dict[str, Any], built: Optional[dict[str, Any]] = None) -> tuple[
    list[str], Optional[float], Optional[int]
]:
    src = built or {}
    genres = _normalize_genres(src.get("genres"), raw.get("genres"))
    score = _float_or_none(src.get("score") or src.get("rating") or raw.get("score") or raw.get("rating"))
    popularity = _int_or_none(
        src.get("popularity")
        or raw.get("added_in_users_favorites")
        or raw.get("added_in_watching_collection")
    )
    return genres, score, popularity


def _year_of(value: Any) -> Optional[int]:
    if value is None or value == "":
        return None
    try:
        y = int(str(value).strip()[:4])
        if 1950 <= y <= 2100:
            return y
    except (TypeError, ValueError):
        pass
    return None


def _slug_base(title: Optional[str], title_en: Optional[str] = None) -> str:
    raw = title_en or title or "anime"
    # Prefer latin characters for URL stability
    if title_en and re.search(r"[a-zA-Z]", title_en):
        raw = title_en
    elif title and re.search(r"[a-zA-Z]", title) and not re.search(r"[a-zA-Z]", title_en or ""):
        raw = title
    base = re.sub(r"[^a-z0-9]+", "-", raw.lower()).strip("-")[:60]
    return base or "anime"


def _card_id(provider: str, raw_id: Any) -> str:
    prefix = _PREFIX.get(provider, "x")
    return f"{prefix}{raw_id}"


def _make_card(
    *,
    provider: str,
    raw_id: Any,
    title: Optional[str],
    title_en: Optional[str] = None,
    year: Optional[int] = None,
    poster: Optional[str] = None,
    backdrop: Optional[str] = None,
    episodes_total: Optional[int] = None,
    is_ongoing: Optional[bool] = None,
    description: Optional[str] = None,
    shikimori_id: Optional[str] = None,
    mal_id: Optional[str] = None,
    kinopoisk_id: Optional[str] = None,
    genres: Optional[list[str]] = None,
    score: Optional[float] = None,
    popularity: Optional[int] = None,
    media_type: Optional[str] = None,
) -> dict[str, Any]:
    cid = _card_id(provider, raw_id)
    clean_genres = _normalize_genres(genres)
    return {
        "id": cid,
        "provider_id": raw_id,
        "primary_provider": provider,
        "providers": [provider],
        "title": title,
        "title_en": title_en,
        "year": year,
        "type": str(media_type).upper() if media_type else None,
        "poster": poster,
        "backdrop": backdrop,
        "episodes_total": episodes_total,
        "is_ongoing": is_ongoing,
        "description": description,
        "genres": clean_genres,
        "score": score,
        "rating": score,
        "popularity": popularity,
        "shikimori_id": str(shikimori_id) if shikimori_id else None,
        "mal_id": str(mal_id) if mal_id else None,
        "kinopoisk_id": str(kinopoisk_id) if kinopoisk_id else None,
        "source_ids": {provider: raw_id},
        "slug": f"{_slug_base(title, title_en)}-{cid}",
    }


def _prefer_text(a: Optional[str], b: Optional[str]) -> Optional[str]:
    if a and a.strip():
        return a
    if b and b.strip():
        return b
    return a or b


def _merge_into(existing: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    """Merge incoming into existing; keep higher-priority primary when better."""
    ex_rank = _PROVIDER_RANK.get(existing.get("primary_provider") or "", 99)
    in_rank = _PROVIDER_RANK.get(incoming.get("primary_provider") or "", 99)

    providers = list(dict.fromkeys([*(existing.get("providers") or []), *(incoming.get("providers") or [])]))
    source_ids = {**(existing.get("source_ids") or {}), **(incoming.get("source_ids") or {})}

    # Prefer AniLibria (or lower rank) as canonical identity
    if in_rank < ex_rank:
        base = dict(incoming)
        donor = existing
    else:
        base = dict(existing)
        donor = incoming

    base["providers"] = providers
    base["source_ids"] = source_ids
    base["title"] = _prefer_text(base.get("title"), donor.get("title"))
    base["title_en"] = _prefer_text(base.get("title_en"), donor.get("title_en"))
    base["poster"] = _prefer_text(base.get("poster"), donor.get("poster"))
    base["backdrop"] = _prefer_text(base.get("backdrop"), donor.get("backdrop"))
    base["description"] = _prefer_text(base.get("description"), donor.get("description"))
    base["shikimori_id"] = base.get("shikimori_id") or donor.get("shikimori_id")
    base["mal_id"] = base.get("mal_id") or donor.get("mal_id")
    base["kinopoisk_id"] = base.get("kinopoisk_id") or donor.get("kinopoisk_id")
    if not base.get("type"):
        base["type"] = donor.get("type")
    if not base.get("year"):
        base["year"] = donor.get("year")
    if not base.get("episodes_total"):
        base["episodes_total"] = donor.get("episodes_total")
    if base.get("is_ongoing") is None:
        base["is_ongoing"] = donor.get("is_ongoing")
    elif donor.get("is_ongoing"):
        base["is_ongoing"] = True

    base["genres"] = _normalize_genres(base.get("genres"), donor.get("genres"))
    base_score = _float_or_none(base.get("score") if base.get("score") is not None else base.get("rating"))
    donor_score = _float_or_none(donor.get("score") if donor.get("score") is not None else donor.get("rating"))
    if base_score is None:
        base_score = donor_score
    elif donor_score is not None:
        base_score = max(base_score, donor_score)
    base["score"] = base_score
    base["rating"] = base_score
    base_pop = _int_or_none(base.get("popularity"))
    donor_pop = _int_or_none(donor.get("popularity"))
    if base_pop is None:
        base["popularity"] = donor_pop
    elif donor_pop is not None:
        base["popularity"] = max(base_pop, donor_pop)

    # Recompute slug from primary identity
    cid = base["id"]
    base["slug"] = f"{_slug_base(base.get('title'), base.get('title_en'))}-{cid}"
    return base


def _should_merge(existing: dict[str, Any], incoming: dict[str, Any], match_key: str) -> bool:
    """Guard against false merges: reject if strong IDs conflict or titles diverge."""
    ex_shiki = existing.get("shikimori_id")
    in_shiki = incoming.get("shikimori_id")

    # If both have shikimori_id and they differ, never merge (different anime).
    if ex_shiki and in_shiki and str(ex_shiki) != str(in_shiki):
        return False

    ex_mal = existing.get("mal_id")
    in_mal = incoming.get("mal_id")
    if ex_mal and in_mal and str(ex_mal) != str(in_mal):
        return False

    # Kodik often keeps the bare RU title on S2+ rows and only marks the season
    # in title_orig («Киберпанк: Бегущие по краю» / «Cyberpunk: Edgerunners 2»).
    # A title:/kp: hit must not glue that row onto the S1 card.
    if not match_key.startswith(("shiki:", "mal:")) and _seasons_conflict(existing, incoming):
        return False

    ex_year = _year_of(existing.get("year"))
    in_year = _year_of(incoming.get("year"))
    # Remakes that share a bare title (Berserk 1997 vs 2016) must not collapse.
    if (
        match_key.startswith("title:")
        and ex_year
        and in_year
        and abs(ex_year - in_year) > 1
    ):
        return False

    # For kinopoisk_id matches: KP often uses one id per franchise (all seasons).
    # Only merge if titles are reasonably similar or one side lacks a shikimori_id.
    if match_key.startswith("kp:"):
        if ex_shiki and in_shiki and str(ex_shiki) != str(in_shiki):
            return False
        # If both have shikimori_id and they differ → blocked above.
        # If one has shikimori_id and the other doesn't, check title similarity.
        if (ex_shiki or in_shiki) and ex_shiki != in_shiki:
            if not _titles_similar(existing, incoming):
                return False

    # For title-based matches, require titles actually overlap significantly.
    if match_key.startswith("title:"):
        if ex_shiki and in_shiki and str(ex_shiki) != str(in_shiki):
            return False
        if not _titles_similar(existing, incoming):
            return False

    return True


def _seasons_conflict(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Same franchise stem on both cards but a different season number.

    Compares every title pair, so «Cyberpunk: Edgerunners 2» (b.title_en) vs
    «Cyberpunk: Edgerunners» (a.title_en) conflicts even when both RU titles
    are the bare «Киберпанк: Бегущие по краю».
    """
    a_titles = [t for t in (a.get("title"), a.get("title_en")) if t]
    b_titles = [t for t in (b.get("title"), b.get("title_en")) if t]
    for ta in a_titles:
        parts_a, season_a = _title_key_parts(ta)
        if not parts_a:
            continue
        for tb in b_titles:
            parts_b, season_b = _title_key_parts(tb)
            if parts_a == parts_b and (season_a or 1) != (season_b or 1):
                return True
    return False


def _titles_similar(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Check if two cards have sufficiently similar titles to merge."""
    pairs = []
    for field in ("title", "title_en"):
        ta = (a.get(field) or "").strip()
        tb = (b.get(field) or "").strip()
        if ta and tb:
            pairs.append((ta.lower(), tb.lower()))

    if not pairs:
        return True  # Can't compare — allow merge

    for ta, tb in pairs:
        # Exact or containment
        if ta == tb or ta in tb or tb in ta:
            return True
        # Normalize and check overlap
        na = normalize_title_key(ta) or ta
        nb = normalize_title_key(tb) or tb
        if na == nb or na in nb or nb in na:
            return True
        # Token overlap: require high similarity — at least 60% of shorter
        # title's tokens present AND at least 2 shared tokens (avoids single
        # common-word matches like "реинкарнация" or "tensei").
        tokens_a = set(na.split())
        tokens_b = set(nb.split())
        if tokens_a and tokens_b:
            overlap = tokens_a & tokens_b
            shorter = min(len(tokens_a), len(tokens_b))
            if shorter > 0 and len(overlap) >= 2 and len(overlap) / shorter >= 0.6:
                return True
    return False


import logging as _logging

_merge_log = _logging.getLogger("unified_catalog.merge")


def _match_key_priority(key: str) -> int:
    """Prefer unique IDs / titles over Kinopoisk (often one id per franchise)."""
    if key.startswith("shiki:") or key.startswith("mal:"):
        return 0
    if key.startswith("title:"):
        return 1
    if key.startswith("kp:"):
        return 2
    return 3


def _dedupe_pass(cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Stable dedupe: first occurrence kept as seed, later matches merge in."""
    by_key: dict[str, int] = {}
    out: list[dict[str, Any]] = []

    for card in cards:
        # Collect all colliding keys; try mergeable ones in priority order.
        # Kinopoisk often reuses one id for a whole franchise (OPM S1+S2), so a
        # kp: hit must not short-circuit a later title:/shiki: merge into the
        # correct season card.
        collisions: list[tuple[str, int]] = []
        seen_idx: set[int] = set()
        for key in _index_keys(card):
            if key not in by_key:
                continue
            idx = by_key[key]
            if idx in seen_idx:
                continue
            seen_idx.add(idx)
            collisions.append((key, idx))

        matched_idx: Optional[int] = None
        matched_key: Optional[str] = None
        if collisions:
            collisions.sort(key=lambda row: (_match_key_priority(row[0]), row[1]))
            for key, idx in collisions:
                if _should_merge(out[idx], card, key):
                    matched_idx = idx
                    matched_key = key
                    break

        if matched_idx is None and not collisions:
            idx = len(out)
            out.append(card)
            for key in _index_keys(card):
                by_key[key] = idx
            continue

        if matched_idx is None:
            # Had index collisions but none were safe to merge (e.g. KP franchise).
            _merge_log.debug(
                "Rejected all merges for %s (%s); collisions=%s",
                card.get("title"),
                card.get("id"),
                [k for k, _ in collisions],
            )
            idx = len(out)
            out.append(card)
            for key in _index_keys(card):
                by_key.setdefault(key, idx)
            continue

        merged = _merge_into(out[matched_idx], card)
        out[matched_idx] = merged
        for key in _index_keys(merged):
            by_key[key] = matched_idx

    # Sort: AniLibria-primary first, then multi-provider, then title
    def sort_key(c: dict[str, Any]) -> tuple:
        return (
            _PROVIDER_RANK.get(c.get("primary_provider") or "", 99),
            -len(c.get("providers") or []),
            (c.get("title") or c.get("title_en") or "").lower(),
        )

    out.sort(key=sort_key)
    return out


def _season_set(card: dict[str, Any]) -> set[int]:
    out: set[int] = set()
    for t in (card.get("title"), card.get("title_en")):
        if t:
            out.add(_title_key_parts(t)[1] or 1)
    return out


_SIDE_KIND_RE = re.compile(r"(?<![a-zа-я])(?:ova|ona|ова|она|special|спэшл)(?![a-zа-я])", re.IGNORECASE)


def _side_kind(card: dict[str, Any]) -> bool:
    return any(
        _SIDE_KIND_RE.search(str(t))
        for t in (card.get("title"), card.get("title_en"))
        if t
    )


def _match_score(al: dict[str, Any], other: dict[str, Any]) -> int:
    """How well a shikimori-less AniLibria card fits a Kodik/Alloha card.

    AniLibria `year` is its own release year (Death Note: 2017 vs premiere
    2006), so it only ever adds points, never removes them.
    """
    score = 0
    ya, yb = _year_of(al.get("year")), _year_of(other.get("year"))
    if ya and yb:
        gap = abs(ya - yb)
        score += 4 if gap == 0 else 2 if gap == 1 else 0
    ea, eb = _int_or_none(al.get("episodes_total")), _int_or_none(other.get("episodes_total"))
    if ea and eb and ea == eb:
        score += 3
    if _season_set(al) & _season_set(other):
        score += 2
    en_a = (al.get("title_en") or "").strip().lower()
    en_b = (other.get("title_en") or "").strip().lower()
    if en_a and en_a == en_b:
        score += 1
    # A plain AniLibria card is not the ONA / OVA / special spin-off row.
    if _side_kind(other) and not _side_kind(al):
        score -= 3
    return score


def dedupe_cards(cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge duplicates across providers.

    AniLibria cards carry no shikimori_id, so in a single first-come pass they
    glued onto whichever Kodik row arrived first («Tokyo Ghoul» took Kodik
    30458 and the real S1 row 22319 was then blocked by the id mismatch).
    Resolve everything else first, then let each such AniLibria card pick its
    BEST candidate (year, episode count, season) — at most one per card.
    """
    deferred = [
        c
        for c in cards
        if c.get("primary_provider") == "anilibria"
        and not c.get("shikimori_id")
        and not c.get("mal_id")
    ]
    if not deferred:
        return _dedupe_pass(cards)
    deferred_ids = {id(c) for c in deferred}
    others = _dedupe_pass([c for c in cards if id(c) not in deferred_ids])

    index: dict[str, list[int]] = {}
    for oi, other in enumerate(others):
        for key in _index_keys(other):
            index.setdefault(key, []).append(oi)

    pairs: list[tuple[int, int, int, int]] = []
    for ai, al in enumerate(deferred):
        seen: set[int] = set()
        for key in _index_keys(al):
            for oi in index.get(key, []):
                if oi in seen:
                    continue
                if _should_merge(others[oi], al, key):
                    seen.add(oi)
                    pairs.append((_match_score(al, others[oi]), -_match_key_priority(key), ai, oi))

    claimed_al: set[int] = set()
    claimed_other: set[int] = set()
    merged_into: dict[int, dict[str, Any]] = {}
    for score, _prio, ai, oi in sorted(pairs, key=lambda p: (-p[0], -p[1], p[2], p[3])):
        if ai in claimed_al or oi in claimed_other:
            continue
        claimed_al.add(ai)
        claimed_other.add(oi)
        merged_into[oi] = _merge_into(others[oi], deferred[ai])

    out = [merged_into.get(oi, other) for oi, other in enumerate(others)]
    out.extend(al for ai, al in enumerate(deferred) if ai not in claimed_al)

    def sort_key(c: dict[str, Any]) -> tuple:
        return (
            _PROVIDER_RANK.get(c.get("primary_provider") or "", 99),
            -len(c.get("providers") or []),
            (c.get("title") or c.get("title_en") or "").lower(),
        )

    out.sort(key=sort_key)
    return out


# ── Source fetchers ───────────────────────────────────────────────────────────


def fetch_anilibria_cards(extractor: Any, release_card_fn: Any) -> list[dict[str, Any]]:
    cards: list[dict[str, Any]] = []
    seen: set[int] = set()
    lock = threading.Lock()

    def push(raw: dict[str, Any]) -> None:
        rid = raw.get("id")
        if rid is None:
            return
        try:
            rid_i = int(rid)
        except (TypeError, ValueError):
            return
        with lock:
            if rid_i in seen:
                return
            seen.add(rid_i)
        built = release_card_fn(raw)
        genres, score, popularity = _anilibria_enrichment(raw, built)
        card = _make_card(
            provider="anilibria",
            raw_id=built.get("id") or rid,
            title=built.get("title"),
            title_en=built.get("title_en"),
            year=_year_of(built.get("year")),
            poster=built.get("poster"),
            backdrop=built.get("backdrop"),
            episodes_total=built.get("episodes_total"),
            is_ongoing=built.get("is_ongoing"),
            description=built.get("description"),
            genres=genres,
            score=score,
            popularity=popularity,
            media_type=built.get("type"),
        )
        with lock:
            cards.append(card)

    try:
        for item in extractor.ongoing() or []:
            if getattr(item, "data", None):
                push(item.data)
    except Exception:
        pass

    def fetch_page(page: int) -> tuple[int, list[dict[str, Any]], Optional[dict[str, Any]]]:
        try:
            resp = extractor.http.get(
                "https://aniliberty.top/api/v1/anime/catalog/releases",
                headers={"Accept": "application/json"},
                params={"page": page, "limit": ANILIBRIA_PAGE_LIMIT, "f[sorting]": "RATING_DESC"},
            )
            resp.raise_for_status()
            body = resp.json()
            data = body.get("data") if isinstance(body, dict) else None
            meta = body.get("meta") if isinstance(body, dict) else None
            rows = [x for x in data if isinstance(x, dict)] if isinstance(data, list) else []
            return page, rows, meta if isinstance(meta, dict) else None
        except Exception:
            return page, [], None

    _, first_rows, first_meta = fetch_page(1)
    for item in first_rows:
        push(item)

    total_pages = ANILIBRIA_MAX_PAGES
    pagination = (first_meta or {}).get("pagination") if first_meta else None
    if isinstance(pagination, dict):
        try:
            reported = int(pagination.get("total_pages") or 0)
            if reported > 0:
                total_pages = min(reported, ANILIBRIA_MAX_PAGES)
        except (TypeError, ValueError):
            pass

    if len(first_rows) < ANILIBRIA_PAGE_LIMIT:
        return cards

    remaining = list(range(2, total_pages + 1))
    with ThreadPoolExecutor(max_workers=FETCH_WORKERS) as pool:
        futures = [pool.submit(fetch_page, p) for p in remaining]
        for fut in as_completed(futures):
            _page, rows, _meta = fut.result()
            if not rows:
                continue
            for item in rows:
                push(item)

    return cards



def _kodik_slug_id(item: dict[str, Any]) -> Optional[str]:
    """Stable Kodik card id: prefer shikimori/mal numeric ids over serial-* strings."""
    for key in ("shikimori_id", "mal_id"):
        val = item.get(key)
        if val is None or str(val).strip() == "":
            continue
        digits = re.sub(r"\D", "", str(val))
        if digits:
            return digits
    md = item.get("material_data") if isinstance(item.get("material_data"), dict) else {}
    mal = md.get("myanimelist_id")
    if mal is not None and str(mal).strip():
        digits = re.sub(r"\D", "", str(mal))
        if digits:
            return digits
    kid = str(item.get("id") or "")
    m = re.search(r"(\d+)$", kid)
    return m.group(1) if m else None


def _kodik_next_cursor(data: dict[str, Any]) -> Optional[str]:
    """Extract cursor from Kodik next_page URL (API rejects numeric page=)."""
    nxt = data.get("next_page")
    if not nxt or not isinstance(nxt, str):
        return None
    try:
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(nxt).query)
        vals = qs.get("next") or []
        return vals[0] if vals else None
    except Exception:
        return None


def fetch_kodik_browse_cards(limit: int = KODIK_BROWSE_LIMIT) -> list[dict[str, Any]]:
    """Bulk Kodik anime via year-scoped /list next_page cursors + classic title seeds.

    Numeric page= is unsupported on kodik-api.com. Unfiltered /list is newest-first,
    so year slices (1980→now) are required for reliable classic coverage.
    """
    if not kodik_token():
        return []
    cards: list[dict[str, Any]] = []
    seen: dict[str, dict[str, Any]] = {}
    raw_rows = 0
    lock = threading.Lock()

    def ingest(results: list[Any]) -> int:
        nonlocal raw_rows
        added = 0
        for item in results:
            if not isinstance(item, dict):
                continue
            slug_id = _kodik_slug_id(item)
            if not slug_id:
                continue
            dedupe_key = str(item.get("shikimori_id") or item.get("mal_id") or slug_id)
            with lock:
                if dedupe_key in seen:
                    # Other translations of the same title: keep the longest span
                    # (a fresh dub can lag the subs by several episodes).
                    _raise_episodes_total(seen[dedupe_key], item)
                    continue
                if len(cards) >= limit:
                    continue
                md = item.get("material_data") if isinstance(item.get("material_data"), dict) else {}
                genres, score, popularity = _kodik_enrichment(md)
                card = _make_card(
                    provider="kodik",
                    raw_id=slug_id,
                    title=item.get("title"),
                    title_en=item.get("title_orig"),
                    year=_year_of(item.get("year") or md.get("year")),
                    poster=md.get("anime_poster_url") or md.get("poster_url"),
                    episodes_total=kodik_item_episodes_total(item),
                    is_ongoing=None,
                    shikimori_id=item.get("shikimori_id"),
                    mal_id=item.get("mal_id") or md.get("myanimelist_id"),
                    kinopoisk_id=item.get("kinopoisk_id"),
                    genres=genres,
                    score=score,
                    popularity=popularity,
                )
                seen[dedupe_key] = card
                cards.append(card)
                added += 1
        return added

    def crawl_list(*, year: Optional[int] = None, max_pages: int = KODIK_MAX_PAGES_PER_YEAR) -> int:
        nonlocal raw_rows
        cursor: Optional[str] = None
        local_added = 0
        for _ in range(max_pages):
            with lock:
                if len(cards) >= limit:
                    break
            params: dict[str, str] = {
                "types": "anime-serial,anime",
                "limit": str(KODIK_LIST_LIMIT),
                "with_material_data": "true",
            }
            if year is not None:
                params["year"] = str(year)
            if cursor:
                params["next"] = cursor
            data = _kodik_api_get("/list?" + urllib.parse.urlencode(params))
            if not data:
                break
            results = data.get("results") or []
            if not isinstance(results, list) or not results:
                break
            with lock:
                raw_rows += len(results)
            before = local_added
            local_added += ingest(results)
            cursor = _kodik_next_cursor(data)
            if not cursor:
                break
            # Full page with zero new uniques → still follow cursor (translation clusters)
            if local_added == before and len(results) < KODIK_LIST_LIMIT:
                break
        return local_added

    year_now = datetime.utcnow().year
    years = list(range(year_now, KODIK_YEAR_START - 1, -1))
    with ThreadPoolExecutor(max_workers=min(FETCH_WORKERS, 6)) as pool:
        futs = [pool.submit(crawl_list, year=y) for y in years]
        for fut in as_completed(futs):
            try:
                fut.result()
            except Exception:
                pass

    # Fallback: unfiltered newest-first crawl if year slices failed entirely
    if not cards:
        crawl_list(year=None, max_pages=KODIK_MAX_PAGES_FALLBACK)

    # Classic title seeds (Death Note / Eva / Bebop / OPM / …) — cheap insurance
    for title in KODIK_CLASSIC_SEEDS:
        with lock:
            if len(cards) >= limit:
                break
        data = _kodik_api_get(
            "/search?"
            + urllib.parse.urlencode(
                {
                    "title": title,
                    "types": "anime-serial,anime",
                    "with_material_data": "true",
                    "limit": "50",
                }
            )
        )
        if not data:
            continue
        results = data.get("results") or []
        if isinstance(results, list):
            with lock:
                raw_rows += len(results)
            ingest(results)

    # Shikimori-id seeds — attaches Kodik even when titles diverge ([ТВ-N], RU/EN).
    for sid in KODIK_CLASSIC_SHIKI_IDS:
        with lock:
            if len(cards) >= limit:
                break
        data = _kodik_api_get(
            "/search?"
            + urllib.parse.urlencode(
                {
                    "shikimori_id": str(sid),
                    "types": "anime-serial,anime",
                    "with_material_data": "true",
                    "limit": "20",
                }
            )
        )
        if not data:
            continue
        results = data.get("results") or []
        if isinstance(results, list):
            with lock:
                raw_rows += len(results)
            ingest(results)

    fetch_kodik_browse_cards.last_raw_rows = raw_rows  # type: ignore[attr-defined]
    with lock:
        return cards[:limit]


def _alloha_is_anime(row: dict[str, Any]) -> bool:
    cat = str(row.get("category") or "")
    cid = row.get("category_id")
    genre = str(row.get("genre") or "").lower()
    if cid in (3, "3") or cat == "Аниме":
        return True
    return "аниме" in genre or "anime" in genre


def _alloha_row_to_card(row: dict[str, Any]) -> Optional[dict[str, Any]]:
    rid = row.get("id_kp") or row.get("id") or row.get("token_movie")
    if rid is None:
        return None
    return _make_card(
        provider="alloha",
        raw_id=rid,
        title=row.get("name"),
        title_en=row.get("original_name"),
        year=_year_of(row.get("year")),
        poster=row.get("poster"),
        episodes_total=_int_or_none(row.get("episode_count") or row.get("episodes")),
        kinopoisk_id=row.get("id_kp"),
        shikimori_id=row.get("id_shiki") or row.get("shikimori_id"),
        genres=_normalize_genres(row.get("genre"), row.get("genres")),
        score=_float_or_none(row.get("rating") or row.get("kp_rating") or row.get("imdb_rating")),
        popularity=_int_or_none(row.get("votes") or row.get("kp_votes")),
    )


def _alloha_paginate(
    token: str,
    *,
    list_name: str,
    order: Optional[str] = None,
    year: Optional[int] = None,
    require_anime: bool = False,
    seen: set[str],
    cards: list[dict[str, Any]],
    limit: int,
) -> int:
    """Return number of new cards ingested."""
    added = 0
    empty = 0
    for page in range(1, ALLOHA_MAX_PAGES + 1):
        if len(cards) >= limit:
            break
        qs: dict[str, str] = {"token": token, "list": list_name, "page": str(page)}
        if order:
            qs["order"] = order
        if year is not None:
            qs["year"] = str(year)
        try:
            root = _http_json(f"{ALLOHA_API}/?{urllib.parse.urlencode(qs)}")
        except Exception:
            break
        if not isinstance(root, dict):
            break
        data = root.get("data")
        if not isinstance(data, list) or not data:
            empty += 1
            if empty >= 2:
                break
            continue
        empty = 0
        before = len(cards)
        for row in data:
            if not isinstance(row, dict):
                continue
            if require_anime and not _alloha_is_anime(row):
                continue
            card = _alloha_row_to_card(row)
            if not card:
                continue
            key = str(card.get("kinopoisk_id") or card.get("provider_id"))
            if key in seen:
                continue
            seen.add(key)
            cards.append(card)
            added += 1
            if len(cards) >= limit:
                break
        if len(cards) == before and page > 2:
            break
    return added


def fetch_alloha_browse_cards(limit: int = 20000) -> list[dict[str, Any]]:
    """Paginate Alloha anime dump when ALLOHA_TOKEN is configured.

    Strategies (deduped by kinopoisk id):
      1. list=anime with several sort orders (API often hard-caps ~500 per order)
      2. list=serial / list=movie filtered to category Аниме
      3. year-scoped list=anime slices (1980→now)
      4. letter/digraph name search filtered to Аниме (fills gaps beyond list caps)
    """
    token = alloha_token()
    if not token:
        return []

    cards: list[dict[str, Any]] = []
    seen: set[str] = set()

    for order in ("date", "year", "name", "id", "rating"):
        _alloha_paginate(
            token,
            list_name="anime",
            order=order,
            require_anime=False,
            seen=seen,
            cards=cards,
            limit=limit,
        )
        if len(cards) >= limit:
            return cards[:limit]

    for list_name in ("serial", "movie"):
        _alloha_paginate(
            token,
            list_name=list_name,
            order="date",
            require_anime=True,
            seen=seen,
            cards=cards,
            limit=limit,
        )
        if len(cards) >= limit:
            return cards[:limit]

    year_now = datetime.utcnow().year
    years = list(range(year_now, ALLOHA_YEAR_START - 1, -1))

    def year_job(year: int) -> list[dict[str, Any]]:
        local: list[dict[str, Any]] = []
        local_seen: set[str] = set()
        _alloha_paginate(
            token,
            list_name="anime",
            order="date",
            year=year,
            require_anime=False,
            seen=local_seen,
            cards=local,
            limit=limit,
        )
        return local

    with ThreadPoolExecutor(max_workers=min(6, FETCH_WORKERS)) as pool:
        futs = [pool.submit(year_job, y) for y in years]
        for fut in as_completed(futs):
            try:
                batch = fut.result()
            except Exception:
                continue
            for card in batch:
                key = str(card.get("kinopoisk_id") or card.get("provider_id"))
                if key in seen:
                    continue
                seen.add(key)
                cards.append(card)
                if len(cards) >= limit:
                    return cards[:limit]

    # Digraph / letter name search — anime-category only (fills beyond list hard-caps).
    letters = list(string.ascii_lowercase)
    prefixes = [a + b for a in letters for b in letters]
    prefixes += list("абвгдежзиклмнопрстуфхцчшэюя")
    prefixes += [
        "nar",
        "one",
        "dea",
        "eva",
        "ble",
        "att",
        "kim",
        "spy",
        "juj",
        "hai",
        "sao",
        "fma",
        "op",
        "hxh",
    ]

    def search_prefix(q: str) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        try:
            root = _http_json(
                f"{ALLOHA_API}/?"
                + urllib.parse.urlencode({"token": token, "name": q, "list": "1"})
            )
        except Exception:
            return out
        if not isinstance(root, dict):
            return out
        data = root.get("data")
        rows = data if isinstance(data, list) else ([data] if isinstance(data, dict) else [])
        for row in rows:
            if isinstance(row, dict) and _alloha_is_anime(row):
                card = _alloha_row_to_card(row)
                if card:
                    out.append(card)
        return out

    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(search_prefix, q) for q in prefixes]
        for fut in as_completed(futs):
            try:
                batch = fut.result()
            except Exception:
                continue
            for card in batch:
                key = str(card.get("kinopoisk_id") or card.get("provider_id"))
                if key in seen:
                    continue
                seen.add(key)
                cards.append(card)
                if len(cards) >= limit:
                    return cards[:limit]

    return cards[:limit]




def _raise_episodes_total(card: dict[str, Any], item: dict[str, Any]) -> None:
    """Lift a Kodik card's episode span to another translation row's, if longer."""
    total = kodik_item_episodes_total(item)
    if total and total > (_int_or_none(card.get("episodes_total")) or 0):
        card["episodes_total"] = total


def _kodik_results_to_cards(results: list[Any], limit: int = 30) -> list[dict[str, Any]]:
    cards: list[dict[str, Any]] = []
    seen: dict[str, dict[str, Any]] = {}
    for item in results:
        if not isinstance(item, dict):
            continue
        slug_id = _kodik_slug_id(item)
        if not slug_id:
            continue
        key = str(item.get("shikimori_id") or item.get("mal_id") or slug_id)
        if key in seen:
            _raise_episodes_total(seen[key], item)
            continue
        md = item.get("material_data") if isinstance(item.get("material_data"), dict) else {}
        genres, score, popularity = _kodik_enrichment(md)
        card = _make_card(
            provider="kodik",
            raw_id=slug_id,
            title=item.get("title"),
            title_en=item.get("title_orig"),
            year=_year_of(item.get("year") or md.get("year")),
            poster=md.get("anime_poster_url") or md.get("poster_url"),
            episodes_total=kodik_item_episodes_total(item),
            shikimori_id=item.get("shikimori_id"),
            mal_id=item.get("mal_id") or md.get("myanimelist_id"),
            kinopoisk_id=item.get("kinopoisk_id"),
            genres=genres,
            score=score,
            popularity=popularity,
        )
        seen[key] = card
        cards.append(card)
        if len(cards) >= limit:
            break
    return cards


def search_kodik(query: str, limit: int = 30) -> list[dict[str, Any]]:
    if not kodik_token():
        return []
    data = _kodik_api_get(
        "/search?"
        + urllib.parse.urlencode(
            {
                "title": query,
                "types": "anime-serial,anime",
                "with_material_data": "true",
                "limit": str(limit),
            }
        )
    )
    if not data:
        return []
    return _kodik_results_to_cards(data.get("results") or [], limit)


def search_alloha(query: str, limit: int = 20) -> list[dict[str, Any]]:
    token = alloha_token()
    if not token:
        return []
    try:
        root = _http_json(
            f"{ALLOHA_API}/?{urllib.parse.urlencode({'token': token, 'name': query, 'list': '1'})}"
        )
    except Exception:
        try:
            root = _http_json(
                f"{ALLOHA_API}/?{urllib.parse.urlencode({'token': token, 'name': query})}"
            )
        except Exception:
            return []
    if not isinstance(root, dict):
        return []
    payload = root.get("data")
    rows: list[Any] = []
    if isinstance(payload, list):
        rows = payload
    elif isinstance(payload, dict) and payload:
        rows = [payload]
    cards: list[dict[str, Any]] = []
    for row in rows[:limit]:
        if not isinstance(row, dict):
            continue
        rid = row.get("id_kp") or row.get("id") or row.get("token_movie")
        if rid is None:
            continue
        cards.append(
            _make_card(
                provider="alloha",
                raw_id=rid,
                title=row.get("name") or query,
                title_en=row.get("original_name"),
                year=_year_of(row.get("year")),
                poster=row.get("poster"),
                kinopoisk_id=row.get("id_kp"),
                shikimori_id=row.get("id_shiki") or row.get("shikimori_id"),
                genres=_normalize_genres(row.get("genre"), row.get("genres")),
                score=_float_or_none(row.get("rating") or row.get("kp_rating") or row.get("imdb_rating")),
                episodes_total=_int_or_none(row.get("episode_count") or row.get("episodes")),
            )
        )
    return cards


def search_anilibria(extractor: Any, release_card_fn: Any, query: str) -> list[dict[str, Any]]:
    try:
        results = extractor.search(query) or []
    except Exception:
        return []
    cards: list[dict[str, Any]] = []
    for item in results:
        data = getattr(item, "data", None)
        if not isinstance(data, dict):
            continue
        built = release_card_fn(data)
        genres, score, popularity = _anilibria_enrichment(data, built)
        cards.append(
            _make_card(
                provider="anilibria",
                raw_id=built.get("id") or data.get("id"),
                title=built.get("title"),
                title_en=built.get("title_en"),
                year=_year_of(built.get("year")),
                poster=built.get("poster"),
                backdrop=built.get("backdrop"),
                episodes_total=built.get("episodes_total"),
                is_ongoing=built.get("is_ongoing"),
                description=built.get("description"),
                genres=genres,
                score=score,
                popularity=popularity,
                media_type=built.get("type"),
            )
        )
    return cards


# ── Cache / public API ────────────────────────────────────────────────────────


def parse_genre_param(
    genre: Optional[str] = None,
    genres: Optional[list[str]] = None,
) -> list[str]:
    """Parse `genre=a,b` and/or repeated genre query values into unique labels."""
    raw: list[str] = []
    if genre:
        raw.extend(part.strip() for part in str(genre).split(",") if part.strip())
    if genres:
        for g in genres:
            if not g:
                continue
            raw.extend(part.strip() for part in str(g).split(",") if part.strip())
    out: list[str] = []
    seen: set[str] = set()
    for label in raw:
        key = label.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(label)
    return out


def _genre_counts(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    labels: dict[str, str] = {}
    for card in items:
        for g in card.get("genres") or []:
            if not g or not str(g).strip():
                continue
            text = str(g).strip()
            key = text.lower()
            labels.setdefault(key, text)
            counts[key] = counts.get(key, 0) + 1
    return [
        {"name": labels[k], "count": counts[k]}
        for k in sorted(counts.keys(), key=lambda k: (-counts[k], labels[k].lower()))
    ]


def _card_matches_genres(card: dict[str, Any], wanted: list[str]) -> bool:
    if not wanted:
        return True
    have = {str(g).strip().lower() for g in (card.get("genres") or []) if g}
    if not have:
        return False
    # OR: any selected genre present on the card
    return any(w.lower() in have for w in wanted)


def _card_matches_query(card: dict[str, Any], query: str) -> bool:
    if not query:
        return True
    q = query.lower().strip()
    if not q:
        return True
    if (
        q in (card.get("title") or "").lower()
        or q in (card.get("title_en") or "").lower()
        or q in (card.get("slug") or "").lower()
    ):
        return True
    # Allow searching by genre name via ?q=
    genres = " ".join(str(g) for g in (card.get("genres") or []) if g).lower()
    return q in genres


def _sort_catalog_items(
    items: list[dict[str, Any]],
    sort: Optional[str],
    order: Optional[str],
) -> list[dict[str, Any]]:
    sort_key = (sort or "").strip().lower()
    if sort_key not in VALID_SORTS:
        return items
    order_key = (order or "").strip().lower()
    if order_key not in VALID_ORDERS:
        order_key = "asc" if sort_key == "title" else "desc"
    reverse = order_key == "desc"

    def value_of(card: dict[str, Any]) -> Any:
        if sort_key == "rating":
            return _float_or_none(card.get("score") if card.get("score") is not None else card.get("rating"))
        if sort_key == "year":
            return _int_or_none(card.get("year"))
        if sort_key == "episodes":
            return _int_or_none(card.get("episodes_total"))
        if sort_key == "popular":
            return _int_or_none(card.get("popularity"))
        # title
        return (card.get("title") or card.get("title_en") or "").lower()

    if sort_key == "title":
        return sorted(items, key=value_of, reverse=reverse)

    present = [c for c in items if value_of(c) is not None]
    missing = [c for c in items if value_of(c) is None]
    present.sort(key=value_of, reverse=reverse)
    return present + missing


def _cache_needs_enrichment(items: list[dict[str, Any]]) -> bool:
    """True when disk/memory cache predates genres/score fields."""
    if not items:
        return False
    sample = items[:120]
    for card in sample:
        if card.get("genres") or card.get("score") is not None or card.get("popularity") is not None:
            return False
    return True


def _rebuild_lookup(items: list[dict[str, Any]]) -> None:
    global _lookup_index
    index: dict[str, dict[str, Any]] = {}
    for card in items:
        for provider, rid in (card.get("source_ids") or {}).items():
            index[f"{provider}:{rid}"] = card
        index[f"id:{card.get('id')}"] = card
    _lookup_index = index


def _save_disk_cache(items: list[dict[str, Any]], meta: dict[str, Any], built_at: float) -> None:
    try:
        payload = {"built_at": built_at, "items": items, "meta": meta}
        tmp = _DISK_CACHE_PATH.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        tmp.replace(_DISK_CACHE_PATH)
    except Exception:
        pass


def _load_disk_cache() -> Optional[dict[str, Any]]:
    try:
        if not _DISK_CACHE_PATH.is_file():
            return None
        data = json.loads(_DISK_CACHE_PATH.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return None
        items = data.get("items")
        if not isinstance(items, list) or not items:
            return None
        return data
    except Exception:
        return None


def build_unified_browse(extractor: Any, release_card_fn: Any) -> dict[str, Any]:
    t0 = time.time()
    sources_ok: dict[str, int] = {}
    blocks: dict[str, Optional[str]] = {}

    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_al = pool.submit(fetch_anilibria_cards, extractor, release_card_fn)
        fut_kd = pool.submit(fetch_kodik_browse_cards)
        fut_ah = pool.submit(fetch_alloha_browse_cards)

        try:
            al = fut_al.result()
        except Exception as exc:  # noqa: BLE001
            al = []
            blocks["anilibria"] = str(exc)[:200]
        try:
            kd = fut_kd.result()
        except Exception as exc:  # noqa: BLE001
            kd = []
            blocks["kodik"] = str(exc)[:200]
        try:
            ah = fut_ah.result()
        except Exception as exc:  # noqa: BLE001
            ah = []
            blocks["alloha"] = str(exc)[:200]

    sources_ok["anilibria"] = len(al)
    sources_ok["kodik"] = len(kd)
    sources_ok["alloha"] = len(ah)
    kodik_raw = int(getattr(fetch_kodik_browse_cards, "last_raw_rows", 0) or 0)
    if kd:
        sources_ok["kodik_raw_rows"] = kodik_raw

    if kodik_token() and not kd:
        from fallbacks import _KODIK_LAST_ERROR

        blocks.setdefault(
            "kodik",
            _KODIK_LAST_ERROR
            or "token present but year /list + classic seeds returned nothing",
        )
    if not alloha_token():
        blocks.setdefault(
            "alloha",
            "missing ALLOHA_TOKEN in apps/web/.env.local — Alloha browse dump skipped",
        )
    elif alloha_token() and not ah:
        blocks.setdefault(
            "alloha",
            "ALLOHA_TOKEN present but list/search returned no anime rows",
        )

    flat: list[dict[str, Any]] = []
    flat.extend(al)
    flat.extend(ah)
    flat.extend(kd)
    merged = dedupe_cards(flat)

    meta = {
        "sources": sources_ok,
        "total": len(merged),
        "deduped_from": len(flat),
        "build_ms": int((time.time() - t0) * 1000),
        "notes": {
            "alloha": (
                "list=anime + serial/movie(Аниме) + year slices + digraph search; "
                "needs ALLOHA_TOKEN (api.apbugall.org)"
            ),
            "collaps": "removed — dead provider, legacy -cl slugs soft-resolve by title",
            "anilibria": "full catalog pagination to exhaustion",
            "kodik": "year-scoped /list next_page (1980→now) + classic title/shiki seeds",
            "animevost": "removed — legacy -av slugs soft-resolve by title",
        },
        "blocked": blocks,
        "ttl_sec": CACHE_TTL_SEC,
        "schema": CACHE_SCHEMA,
    }
    return {"items": merged, "meta": meta}



def _apply_built(built: dict[str, Any], *, built_at: Optional[float] = None) -> None:
    now = built_at if built_at is not None else time.time()
    items = built["items"]
    # Genre chips are expensive over full catalog — compute once per build.
    genres = _genre_counts(items)
    meta = {**(built.get("meta") or {}), "genres": genres}
    with _cache_lock:
        _browse_cache["items"] = items
        _browse_cache["meta"] = meta
        _browse_cache["genres"] = genres
        _browse_cache["built_at"] = now
        _rebuild_lookup(items)
    _save_disk_cache(items, meta, now)


def _ensure_disk_seed() -> None:
    global _disk_loaded
    with _cache_lock:
        if _disk_loaded or _browse_cache.get("items"):
            _disk_loaded = True
            return
        _disk_loaded = True
    disk = _load_disk_cache()
    if not disk:
        return
    items = disk.get("items") or []
    meta = disk.get("meta") if isinstance(disk.get("meta"), dict) else {}
    built_at = float(disk.get("built_at") or 0)
    with _cache_lock:
        if _browse_cache.get("items"):
            return
        genres = meta.get("genres") if isinstance(meta.get("genres"), list) else _genre_counts(items)
        _browse_cache["items"] = items
        _browse_cache["meta"] = {**meta, "from_disk": True, "genres": genres}
        _browse_cache["genres"] = genres
        _browse_cache["built_at"] = built_at
        _rebuild_lookup(items)


def _rebuild_and_store(
    extractor: Any, release_card_fn: Any, *, force: bool = False
) -> dict[str, Any]:
    """Serialize full crawls so startup + first request don't double-fetch."""
    with _build_lock:
        if not force:
            with _cache_lock:
                age = time.time() - float(_browse_cache.get("built_at") or 0)
                items = _browse_cache.get("items") or []
                # Another thread finished while we waited for the lock.
                if items and age < 45.0:
                    return {"items": list(items), "meta": dict(_browse_cache.get("meta") or {})}
        built = build_unified_browse(extractor, release_card_fn)
        _apply_built(built)
        return built


def _schedule_refresh(extractor: Any, release_card_fn: Any) -> None:
    global _refresh_thread
    with _refresh_lock:
        if _refresh_thread is not None and _refresh_thread.is_alive():
            return

        def run() -> None:
            try:
                _rebuild_and_store(extractor, release_card_fn, force=False)
            except Exception:
                pass

        _refresh_thread = threading.Thread(target=run, name="catalog-refresh", daemon=True)
        _refresh_thread.start()


def warm_unified_catalog(extractor: Any, release_card_fn: Any, *, force: bool = False) -> None:
    """Seed from disk then refresh in background (or sync if force and empty)."""
    _ensure_disk_seed()
    with _cache_lock:
        empty = not _browse_cache.get("items")
        age = time.time() - float(_browse_cache.get("built_at") or 0)
        items = list(_browse_cache.get("items") or [])
        meta = dict(_browse_cache.get("meta") or {})
        schema_stale = int(meta.get("schema") or 0) < CACHE_SCHEMA or _cache_needs_enrichment(items)
        stale = force or empty or age > CACHE_TTL_SEC or schema_stale
    if empty and force:
        _rebuild_and_store(extractor, release_card_fn, force=True)
        return
    if stale:
        _schedule_refresh(extractor, release_card_fn)


def get_unified_catalog(
    extractor: Any,
    release_card_fn: Any,
    *,
    page: int = 1,
    limit: int = PAGE_SIZE_DEFAULT,
    force: bool = False,
    q: Optional[str] = None,
    genre: Optional[str] = None,
    genres: Optional[list[str]] = None,
    sort: Optional[str] = None,
    order: Optional[str] = None,
) -> dict[str, Any]:
    limit = max(1, min(int(limit), 48))
    page = max(1, int(page))
    now = time.time()
    wanted_genres = parse_genre_param(genre, genres)
    sort_key = (sort or "").strip().lower() or None
    if sort_key and sort_key not in VALID_SORTS:
        sort_key = None
    order_key = (order or "").strip().lower() or None
    if order_key and order_key not in VALID_ORDERS:
        order_key = None

    _ensure_disk_seed()

    with _cache_lock:
        items_mem: list[dict[str, Any]] = list(_browse_cache.get("items") or [])
        built_at = float(_browse_cache.get("built_at") or 0)
        meta_mem = dict(_browse_cache.get("meta") or {})
        schema_stale = (
            int(meta_mem.get("schema") or 0) < CACHE_SCHEMA or _cache_needs_enrichment(items_mem)
        )
        stale = force or (now - built_at) > CACHE_TTL_SEC or not items_mem or schema_stale

    if not items_mem or force:
        _rebuild_and_store(extractor, release_card_fn, force=force)
    elif stale:
        _schedule_refresh(extractor, release_card_fn)

    with _cache_lock:
        items: list[dict[str, Any]] = list(_browse_cache["items"])
        meta = dict(_browse_cache.get("meta") or {})
        built_at = float(_browse_cache.get("built_at") or now)
        genre_meta = list(_browse_cache.get("genres") or meta.get("genres") or [])

    if not genre_meta:
        genre_meta = _genre_counts(items)
        with _cache_lock:
            _browse_cache["genres"] = genre_meta

    query = (q or "").strip()
    if query:
        items = [c for c in items if _card_matches_query(c, query)]
        items = _rank_search_hits(items, query.lower())

    if wanted_genres:
        items = [c for c in items if _card_matches_genres(c, wanted_genres)]

    if sort_key:
        items = _sort_catalog_items(items, sort_key, order_key)

    start = (page - 1) * limit
    end = start + limit
    slice_ = items[start:end]
    total = len(items)
    meta = {
        **meta,
        "page": page,
        "limit": limit,
        "returned": len(slice_),
        "total": total,
        "total_pages": max(1, int(math.ceil(total / float(limit)))) if total else 0,
        "cached_age_sec": int(now - built_at),
        "query": query or None,
        "genre": wanted_genres or None,
        "sort": sort_key,
        "order": order_key
        or (("asc" if sort_key == "title" else "desc") if sort_key else None),
        "genres": genre_meta,
        "schema": CACHE_SCHEMA,
        "refreshing": bool(
            _refresh_thread is not None and _refresh_thread.is_alive()
        ),
    }
    return {"results": slice_, "meta": meta}


def _rank_search_hits(cards: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    """Prefer exact / prefix title matches over loose substring hits (Death Billiards…)."""
    q = (query or "").strip().lower()
    q_norm = normalize_title_key(q) or q

    def score(c: dict[str, Any]) -> tuple:
        title = (c.get("title") or "").lower()
        title_en = (c.get("title_en") or "").lower()
        slug = (c.get("slug") or "").lower()
        t_norm = normalize_title_key(c.get("title") or "")
        e_norm = normalize_title_key(c.get("title_en") or "")
        exact = int(title == q or title_en == q or t_norm == q_norm or e_norm == q_norm)
        prefix = int(
            title.startswith(q)
            or title_en.startswith(q)
            or t_norm.startswith(q_norm)
            or e_norm.startswith(q_norm)
        )
        token = int(q_norm in t_norm.split() or q_norm in e_norm.split() or q in title.split() or q in title_en.split())
        providers = len(c.get("providers") or [])
        year = c.get("year") or 9999
        return (-exact, -prefix, -token, -providers, year, slug)

    return sorted(cards, key=score)


def _cache_search_hits(query: str, limit: int = 48) -> list[dict[str, Any]]:
    """Match against the unified browse cache so classic seeds always surface."""
    q = (query or "").strip().lower()
    if not q:
        return []
    _ensure_disk_seed()
    with _cache_lock:
        items = list(_browse_cache.get("items") or [])
    hits = [
        c
        for c in items
        if q in (c.get("title") or "").lower()
        or q in (c.get("title_en") or "").lower()
        or q in (c.get("slug") or "").lower()
    ]
    return _rank_search_hits(hits, q)[: max(1, min(limit, 48))]


def unified_search(
    extractor: Any,
    release_card_fn: Any,
    query: str,
    *,
    limit: int = 48,
    genre: Optional[str] = None,
    genres: Optional[list[str]] = None,
    sort: Optional[str] = None,
    order: Optional[str] = None,
) -> dict[str, Any]:
    q = (query or "").strip()
    if not q:
        return {"results": [], "meta": {"sources": {}}}

    cap = max(1, min(limit, 48))
    wanted_genres = parse_genre_param(genre, genres)
    batches: list[list[dict[str, Any]]] = []
    sources_ok: dict[str, int] = {}

    # Browse cache first — guarantees Death Note / Eva / Bebop seeds appear.
    cached = _cache_search_hits(q, limit=cap * 2 if wanted_genres else cap)
    batches.append(cached)
    sources_ok["cache"] = len(cached)

    # Providers in parallel — serial AL→Kodik→Alloha was the search bottleneck.
    with ThreadPoolExecutor(max_workers=3) as pool:
        fut_al = pool.submit(search_anilibria, extractor, release_card_fn, q)
        fut_kd = pool.submit(search_kodik, q)
        fut_ah = pool.submit(search_alloha, q)

        try:
            al = fut_al.result()
        except Exception:  # noqa: BLE001
            al = []
        try:
            kd = fut_kd.result()
        except Exception:  # noqa: BLE001
            kd = []
        try:
            ah = fut_ah.result()
        except Exception:  # noqa: BLE001
            ah = []

    batches.extend([al, kd, ah])
    sources_ok["anilibria"] = len(al)
    sources_ok["kodik"] = len(kd)
    sources_ok["alloha"] = len(ah)

    flat: list[dict[str, Any]] = []
    for batch in batches:
        flat.extend(batch)
    merged = _rank_search_hits(dedupe_cards(flat), q)
    if wanted_genres:
        merged = [c for c in merged if _card_matches_genres(c, wanted_genres)]
    sort_key = (sort or "").strip().lower() or None
    if sort_key in VALID_SORTS:
        merged = _sort_catalog_items(merged, sort_key, order)
    merged = merged[:cap]

    # Warm lookup index with search hits
    with _cache_lock:
        for card in merged:
            for provider, rid in (card.get("source_ids") or {}).items():
                _lookup_index[f"{provider}:{rid}"] = card
            _lookup_index[f"id:{card.get('id')}"] = card

    return {
        "results": merged,
        "meta": {
            "sources": sources_ok,
            "total": len(merged),
            "deduped_from": len(flat),
            "query": q,
            "genre": wanted_genres or None,
            "sort": sort_key if sort_key in VALID_SORTS else None,
        },
    }


def lookup_cached(provider: str, release_id: Any) -> Optional[dict[str, Any]]:
    with _cache_lock:
        return _lookup_index.get(f"{provider}:{release_id}") or _lookup_index.get(
            f"id:{_PREFIX.get(provider, 'x')}{release_id}"
        )



def lookup_animevost(release_id: int, title_hint: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Soft-fail legacy -av{id} slugs after AnimeVost removal.

    Prefer a catalog card matched by title hint (Alloha/Kodik/AniLibria).
    Otherwise return a stub so watch/room can resolve streams by title.
    """
    cached = lookup_cached("animevost", release_id)
    if cached:
        return cached

    hint = (title_hint or "").replace("-", " ").strip()
    if hint:
        key = normalize_title_key(hint)
        with _cache_lock:
            items = list(_browse_cache.get("items") or [])
        for card in items:
            for t in (card.get("title_en"), card.get("title")):
                if t and normalize_title_key(t) == key:
                    return card
            for t in (card.get("title_en"), card.get("title")):
                if not t:
                    continue
                nk = normalize_title_key(t)
                if key and nk and (key in nk or nk in key):
                    return card

        # Live search other providers by title (best-effort).
        for batch in (
            search_alloha(hint, limit=8),
            search_kodik(hint, limit=8),
        ):
            for card in batch:
                return card

        stub = _make_card(
            provider="animevost",
            raw_id=release_id,
            title=hint,
            title_en=hint if re.search(r"[a-zA-Z]", hint) else None,
        )
        stub["legacy"] = True
        stub["legacy_note"] = "AnimeVost removed — resolving via other providers by title"
        with _cache_lock:
            _lookup_index[f"animevost:{release_id}"] = stub
        return stub
    return None


def animevost_episode_count(release_id: int) -> int:
    """AnimeVost removed — always 0 (callers should use resolved provider metadata)."""
    _ = release_id
    return 0
