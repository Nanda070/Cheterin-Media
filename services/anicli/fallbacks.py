"""
Secondary stream resolvers for ChetMedia (Alloha / Collaps / Kodik).

Preference: native MP4/HLS URLs for WatchPlayer — never rely on ad-laden iframes
unless no direct file link can be resolved.
"""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout, as_completed
from typing import Any, Callable, Optional

# Per-batch wall clock for parallel Alloha/Collaps/Kodik collect.
# Kodik long-runners (One Piece 1000+) need headroom after API + first stream extract;
# keep this modest — resolve_kodik itself is optimized to return iframe/HLS quickly.
FALLBACK_PROVIDER_TIMEOUT = float(os.getenv("CHETMEDIA_FALLBACK_TIMEOUT", "6"))

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)

# Prefer kodik-api.com first: kodikapi.com often fails DNS in some regions.
# Override with comma-separated KODIK_API_HOSTS if needed.
def _kodik_api_hosts() -> tuple[str, ...]:
    raw = (os.getenv("KODIK_API_HOSTS") or "").strip()
    if raw:
        hosts = tuple(h.strip().rstrip("/") for h in raw.split(",") if h.strip())
        if hosts:
            return hosts
    return (
        "https://kodik-api.com",
        "https://kodikapi.com",
    )


KODIK_API_HOSTS = _kodik_api_hosts()
KODIK_API_TIMEOUT = float(os.getenv("KODIK_API_TIMEOUT", "6"))
# Stream extract per dub — fail fast to iframe so try_fallbacks stays under budget.
KODIK_STREAM_TIMEOUT = float(os.getenv("KODIK_STREAM_TIMEOUT", "3.5"))
KODIK_MAX_DUBS = int(os.getenv("KODIK_MAX_DUBS", "4"))
KODIK_PLAYER_HOSTS = (
    "https://kodikplayer.com",
    "https://kodik.info",
    "https://aniqit.com",
)
# Reachable default when local DNS fails for kodik.info / aniqit.com.
KODIK_PLAYER_PREFERRED = "kodikplayer.com"
JP_SUB_VOICE_LABEL = "JP · субтитры"

# api.alloha.tv often has an expired TLS cert; apbugall.org is the working mirror.
ALLOHA_API = os.getenv("ALLOHA_API_BASE", "https://api.apbugall.org").rstrip("/")
COLLAPS_API = os.getenv("COLLAPS_API_BASE", "https://api.bhcesh.me").rstrip("/")
ALLOHA_DIRECT = os.getenv("ALLOHA_DIRECT_BASE", "https://api.apbugall.org").rstrip("/")


def _truthy(name: str, default: str = "") -> bool:
    return os.getenv(name, default).strip().lower() in ("1", "true", "yes", "on")


def alloha_token() -> str:
    return (os.getenv("ALLOHA_TOKEN") or "").strip()


def alloha_secret() -> str:
    return (os.getenv("ALLOHA_SECRET_TOKEN") or "").strip()


def collaps_token() -> str:
    return (os.getenv("COLLAPS_TOKEN") or "").strip()


def kodik_token() -> str:
    return (os.getenv("KODIK_TOKEN") or "").strip()


def _http_json(
    url: str,
    *,
    method: str = "GET",
    data: Optional[bytes] = None,
    headers: Optional[dict[str, str]] = None,
    timeout: float = 18,
) -> Any:
    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json,*/*"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", "replace")
    if not raw:
        return None
    return json.loads(raw)


def _http_text(
    url: str,
    *,
    method: str = "GET",
    data: Optional[bytes] = None,
    headers: Optional[dict[str, str]] = None,
    timeout: float = 18,
) -> str:
    hdrs = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", "replace")


def _abs_url(value: Optional[str]) -> Optional[str]:
    if not value or not isinstance(value, str):
        return None
    v = value.strip()
    if not v:
        return None
    if v.startswith("//"):
        return f"https:{v}"
    return v


# Roman season markers commonly used in EN titles (Mushoku Tensei III, …).
_ROMAN_SEASON = {
    "ii": 2,
    "iii": 3,
    "iv": 4,
    "v": 5,
    "vi": 6,
    "vii": 7,
    "viii": 8,
    "ix": 9,
    "x": 10,
}
_RU_SEASON_WORD = {
    "перв": 1,
    "втор": 2,
    "трет": 3,
    "четвёрт": 4,
    "четверт": 4,
    "пят": 5,
}


def _season_hint(*titles: Optional[str]) -> Optional[int]:
    """Best-effort season number from title(s), if present."""
    for raw in titles:
        if not raw:
            continue
        t = str(raw).lower()
        # Kodik-style brackets: [ТВ-2] / [TV-1] / bare [ТВ] ≡ S1.
        m = re.search(r"\[\s*(?:тв|tv)\s*[-\s]?(\d{1,2})\s*\]", t, re.I)
        if m:
            n = int(m.group(1))
            if 1 <= n <= 40:
                return n
        if re.search(r"\[\s*(?:тв|tv)\s*\]", t, re.I):
            return 1
        for rx in (
            r"(?:season|сезон)\s*(\d{1,2})",
            r"(\d{1,2})\s*(?:st|nd|rd|th)?\s*season",
            r"\bs(?:eason)?\s*(\d{1,2})\b",
            r"\((\d{1,2})\s*сезон",
            r"[\s\-](\d{1,2})\s*$",
            r"[\s\-](\d{1,2})\s*[:：\[\(]",
        ):
            m = re.search(rx, t, re.I)
            if m:
                n = int(m.group(1))
                if 1 <= n <= 40:
                    return n
        m = re.search(
            r"(?:^|[\s\-–—:：])(viii|vii|iii|ii|iv|ix|vi|x|v)(?=$|[\s:：\[\(])",
            t,
            re.I,
        )
        if m:
            return _ROMAN_SEASON.get(m.group(1).lower())
        for stem, num in _RU_SEASON_WORD.items():
            if stem in t and "сезон" in t:
                return num
    return None


def _seasons_compatible(
    query_season: Optional[int], cand_season: Optional[int]
) -> bool:
    """Hard season identity both ways.

    Bare franchise title (no marker) ≡ season 1 when the other side is explicit.
    So S1 (al9307 / Edgerunners) rejects «Edgerunners 2», and S2 rejects bare S1.
    """
    q = 1 if query_season is None else int(query_season)
    if cand_season is None:
        return q == 1
    return q == int(cand_season)


def _roman_season_to_arabic(text: str) -> Optional[str]:
    m = re.match(
        r"^(.*?)([\s\-–—]+)(VIII|VII|III|II|IV|IX|VI|X|V)\s*$",
        text.strip(),
        re.I,
    )
    if not m:
        return None
    num = _ROMAN_SEASON.get(m.group(3).lower())
    if not num:
        return None
    return f"{m.group(1).strip()} {num}"


def _title_queries(*titles: Optional[str]) -> list[str]:
    """Search strings for fallbacks: exact → stripped subtitle → III→3 → base.

    AnimeVost indexes season titles as e.g. \"Mushoku Tensei 3\", not
    \"Mushoku Tensei III: Isekai…\". Base (no season) is tried last.
    """
    out: list[str] = []
    bases: list[str] = []

    def add(q: Optional[str]) -> None:
        q = re.sub(r"\s+", " ", (q or "").strip())
        if q and q not in out:
            out.append(q)

    for raw in titles:
        if not raw or not str(raw).strip():
            continue
        raw_s = str(raw).strip()
        add(raw_s)
        head = re.split(r"\s*[:：]\s*", raw_s, maxsplit=1)[0].strip()
        add(head)
        # "Name: Subtitle 3" → keep season on the franchise head
        hint_raw = _season_hint(raw_s)
        hint_head = _season_hint(head)
        if hint_raw and not hint_head and head:
            add(f"{head} {hint_raw}")
        arabic = _roman_season_to_arabic(head)
        if arabic:
            add(arabic)
        # "Title 2nd Season" / "Title Season 3" / "Title S3"
        m = re.match(
            r"^(.*?)(?:,?\s+)?(?:(\d{1,2})(?:st|nd|rd|th)?\s+season|season\s+(\d{1,2})|s(\d{1,2}))\s*$",
            head,
            re.I,
        )
        if m:
            num = next((g for g in m.groups()[1:] if g), None)
            core = (m.group(1) or "").strip(" ,-–—")
            if core and num:
                add(f"{core} {num}")
        # Russian "… (третий сезон)" / trailing " 3"
        ru = re.sub(
            r"\s*\((?:перв|втор|трет|четвёрт|четверт|пят)\w*\s+сезон\)\s*$",
            "",
            head,
            flags=re.I,
        ).strip()
        if ru != head:
            add(ru)
            hint = _season_hint(head)
            if hint:
                add(f"{ru} {hint}")
        base = re.sub(
            r"([\s\-–—]+)(?:VIII|VII|III|II|IV|IX|VI|X|V|\d{1,2}(?:st|nd|rd|th)?\s+season|season\s+\d{1,2}|s\d{1,2}|\d{1,2})\s*$",
            "",
            head,
            flags=re.I,
        ).strip()
        base = re.sub(
            r"\s*\((?:перв|втор|трет|четвёрт|четверт|пят)\w*\s+сезон\)\s*$",
            "",
            base,
            flags=re.I,
        ).strip()
        if base and base.lower() != head.lower():
            bases.append(base)

    for b in bases:
        add(b)
    return out


# Reject weak fuzzy hits (e.g. «Адский рай» → «Адский босс» / Helluva Boss).
# AniLibria stays strict; Kodik uses a lower floor so decent title-only hits
# still surface as alternate players (year/kind are soft ranking, not hard reject).
MIN_TITLE_MATCH_SCORE = 8
KODIK_MIN_TITLE_MATCH_SCORE = int(os.getenv("KODIK_MIN_TITLE_MATCH_SCORE", "5"))

_TITLE_STOPWORDS = frozenset(
    {
        "tv",
        "ova",
        "ona",
        "movie",
        "film",
        "the",
        "a",
        "an",
        "and",
        "of",
        "to",
        "сезон",
        "season",
        "часть",
        "part",
    }
)


def _norm_for_match(value: Optional[str]) -> str:
    s = (value or "").lower().replace("ё", "е")
    s = re.sub(r"\[.*?\]", " ", s)
    s = re.sub(r"[^\w\s]+", " ", s, flags=re.UNICODE)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _significant_tokens(value: Optional[str]) -> list[str]:
    return [
        p
        for p in _norm_for_match(value).split()
        if len(p) > 2 and p not in _TITLE_STOPWORDS
    ]


def _title_match_score(candidate: str, needle: str, season: Optional[int]) -> int:
    """Score title similarity. Prefer exact / full contains / all significant tokens.

    Intentionally does NOT award points for bare substring tokens inside longer
    words (hell ⊂ helluva) or a single shared adjective (адский рай ≠ адский босс).
    """
    c = _norm_for_match(candidate)
    n = _norm_for_match(needle)
    if not c or not n:
        return -1

    score = 0
    if c == n:
        score = 20
    elif n in c:
        # Query contained in a longer catalog title (franchise → full name) — good.
        score = 14
    elif c in n:
        # Candidate contained in query — block short fragments ("hells" ⊂ longer query).
        if len(c) >= max(6, int(len(n) * 0.55)):
            score = 14
        else:
            score = 2
    else:
        n_toks = _significant_tokens(needle)
        c_toks = set(_significant_tokens(candidate))
        if n_toks:
            hits = sum(1 for t in n_toks if t in c_toks)
            if hits == len(n_toks) and len(n_toks) >= 2:
                score = 12
            elif hits == len(n_toks) and len(n_toks) == 1 and len(n_toks[0]) >= 6:
                score = 10
            elif hits >= 2 and hits * 2 >= len(n_toks):
                score = 5
            else:
                score = 0

    # Always gate on season identity — including bare S1 queries (season=None).
    # Without this, "Edgerunners" ⊂ "Edgerunners 2" scores 14 and Kodik S2 leaks
    # onto the S1 watch page.
    cand_season = _season_hint(candidate)
    if score > 0 and not _seasons_compatible(season, cand_season):
        return -1

    if season and score > 0:
        season_hit = False
        if re.search(rf"(?<!\d){season}(?!\d)", c):
            season_hit = True
        if season == 2 and re.search(r"(?<![i])\bii\b(?!i)|втор", c):
            season_hit = True
        if season == 3 and re.search(r"\biii\b|трет", c):
            season_hit = True
        if season_hit:
            score += 6
        elif re.search(r"\b(?:ii|iii|iv|v|vi|\d)\b|сезон|season", c):
            # Ambiguous leftover markers — soft deprioritize only.
            score -= 6
    return score


def best_title_score(
    candidate_titles: list[Optional[str]],
    title: str,
    title_en: Optional[str] = None,
    season: Optional[int] = None,
) -> int:
    """Best score of candidate title variants against RU/EN needles."""
    if season is None:
        season = _season_hint(title, title_en)
    needles = [t for t in (title, title_en) if t and str(t).strip()]
    if not needles:
        return -1
    best = -1
    for cand in candidate_titles:
        if not cand:
            continue
        for needle in needles:
            best = max(best, _title_match_score(str(cand), str(needle), season))
    return best


def title_match_ok(
    candidate_titles: list[Optional[str]],
    title: str,
    title_en: Optional[str] = None,
    *,
    min_score: int = MIN_TITLE_MATCH_SCORE,
) -> bool:
    return best_title_score(candidate_titles, title, title_en) >= min_score


def _int_positive(value: Any) -> Optional[int]:
    try:
        n = int(float(value))
    except (TypeError, ValueError):
        return None
    return n if n > 0 else None


def release_type_value(data: dict[str, Any]) -> Optional[str]:
    """AniLibria `type.value` (TV / MOVIE / OVA / …) uppercased."""
    raw = data.get("type")
    if isinstance(raw, dict):
        val = raw.get("value") or raw.get("description")
        return str(val).strip().upper() or None if val is not None else None
    if isinstance(raw, str) and raw.strip():
        return raw.strip().upper()
    return None


def normalize_media_kind(kind: Optional[str]) -> Optional[str]:
    """Collapse Shikimori kind / AniLibria type into tv|movie|ova|ona|special."""
    if not kind:
        return None
    k = str(kind).strip().lower().replace("-", "_")
    if k in {"tv", "tv_13", "tv_24", "tv_48", "serial", "series"}:
        return "tv"
    if k in {"movie", "film", "films", "movies"}:
        return "movie"
    if k in {"ova"}:
        return "ova"
    if k in {"ona"}:
        return "ona"
    if k in {"special", "tv_special", "music", "pv", "cm"}:
        return "special"
    return None


# Theatrical / OVA-pack / remake markers that distinguish franchise films from TV.
# Keep Evangelion Rebuild tokens; also catch Ordinal Scale, Heaven's Feel, etc.
_FRANCHISE_MARKER_RE = re.compile(
    r"""
    \brebuild\b
    | \byou\s+are\s*\(?\s*not\s*\)?\s*alone\b
    | \byou\s+can\s*\(?\s*not\s*\)?\s*advance\b
    | \bthrice\s+upon\s+a\s+time\b
    | \b3\.0\s*\+\s*1(?:\.0+)?\b
    | \b(?:1|2)\.(?:0|11|22)\b
    | \b1\.11\b
    | \b2\.22\b
    | \bdeath\s*(?:&|and)\s*rebirth\b
    | \bend\s+of\s+evangelion\b
    | \bordinal\s+scale\b
    | \bheavens?\s+feel\b
    | \bthe\s+last\b
    | \bfilm\b
    | \bфильм\b
    | \bmovie\b
    | \bcinema\b
    | \btheatrical\b
    | \bкино(?:версия|театр)?\b
    | \bova\b
    | \bona\b
    | \bspecial\b
    | \bспец(?:иал|выпуск|сери)\w*\b
    | \bспешл\b
    """,
    re.IGNORECASE | re.VERBOSE,
)

# Typical short OVA / film packs — not a TV cour.
_SHORT_OVA_EPS = 3


def franchise_disambiguators(*titles: Optional[str]) -> frozenset[str]:
    """Normalized franchise markers present in any title variant."""
    found: set[str] = set()
    for raw in titles:
        if not raw:
            continue
        text = str(raw)
        for m in _FRANCHISE_MARKER_RE.finditer(text):
            found.add(_norm_for_match(m.group(0)))
    return frozenset(found)


def _candidate_title_list(data: dict[str, Any]) -> list[Optional[str]]:
    name = data.get("name") or {}
    if isinstance(name, str):
        main, eng = name, data.get("name_english") or data.get("title_en")
    else:
        main = name.get("main")
        eng = name.get("english")
    return [main, eng, data.get("alias"), data.get("title"), data.get("title_en")]


def release_episodes_total(data: dict[str, Any]) -> int:
    """AniLibria episodes_total / episodes_count (0 if unknown)."""
    for key in ("episodes_total", "episodes_count"):
        n = _int_positive(data.get(key))
        if n:
            return n
    eps = data.get("episodes")
    if isinstance(eps, list) and eps:
        return len(eps)
    if isinstance(eps, dict) and eps:
        return len(eps)
    return 0


def _wants_series_catalog(
    kind: Optional[str], episode: Optional[int]
) -> bool:
    """True when resolve should prefer multi-ep TV over franchise films/OVA packs."""
    expected = normalize_media_kind(kind)
    if expected == "tv":
        return True
    if expected in {"movie", "ova", "ona", "special"}:
        return False
    # No kind from Shikimori: ep 2+ cannot be a theatrical one-shot.
    return episode is not None and int(episode) > 1


def _looks_like_feature_release(
    data: dict[str, Any], actual: Optional[str]
) -> bool:
    """Movie / special / single-ep (or short OVA pack) — not a TV cour."""
    if actual in {"movie", "special"}:
        return True
    eps = release_episodes_total(data)
    if eps == 1:
        return True
    if actual in {"ova", "ona"} and (eps == 0 or eps <= _SHORT_OVA_EPS):
        return True
    return False


def _extra_franchise_tokens(
    candidate_titles: list[Optional[str]],
    *query_titles: Optional[str],
) -> frozenset[str]:
    """Significant tokens in the AL title that are absent from the query.

    Catches «Наруто» ⊂ «Наруто: Последний фильм», «SAO» ⊂ «… Ordinal Scale»
    without relying on Evangelion-specific rebuild markers alone.
    """
    q_toks: set[str] = set()
    for raw in query_titles:
        if raw:
            q_toks.update(_significant_tokens(raw))
    c_toks: set[str] = set()
    for raw in candidate_titles:
        if raw:
            c_toks.update(_significant_tokens(raw))
    return frozenset(c_toks - q_toks)


def anilibria_match_score(
    data: dict[str, Any],
    title: str,
    title_en: Optional[str] = None,
    *,
    kind: Optional[str] = None,
    year: Optional[int] = None,
    episode: Optional[int] = None,
) -> int:
    """Score an AniLibria release for fuzzy resolve.

    Title score is primary (keeps Hell's Paradise / Helluva Boss rejected).
    Kind + year + film/OVA markers + episode span stop franchise movies /
    short OVA packs replacing TV ep 1 (Evangelion, Naruto, Fate, SAO, …).
    Movie queries still match MOVIE releases.
    """
    titles = _candidate_title_list(data)
    score = best_title_score(titles, title, title_en)
    if score < 0:
        return score
    # Year/kind/episode bonuses must not rescue a weak or zero title score
    # (e.g. «Реинкарнация безработного» → «Реинкарнация аристократа» via year=2026,
    # or «Mushoku Tensei» → «Mushoku no Eiyuu»). Title remains the gate.
    if score < MIN_TITLE_MATCH_SCORE:
        return -1

    # Hard season gate both ways: S2+ ↛ bare S1 (9307), and S1 ↛ «… 2» rows.
    query_season = _season_hint(title, title_en)
    cand_season = _season_hint(*titles)
    if not _seasons_compatible(query_season, cand_season):
        return -1

    expected = normalize_media_kind(kind)
    actual = normalize_media_kind(release_type_value(data))
    eps_total = release_episodes_total(data)
    wants_series = _wants_series_catalog(kind, episode)
    is_feature = _looks_like_feature_release(data, actual)

    # Explicit kind from catalog/Shikimori is authoritative.
    if expected and actual and expected != actual:
        if expected == "tv" and actual in {"movie", "special"}:
            return -1
        if expected == "tv" and actual in {"ova", "ona"}:
            # Short OVA packs must never win a TV resolve; longer OVA series
            # are heavily deprioritized so a real TV row still wins.
            if eps_total == 0 or eps_total <= _SHORT_OVA_EPS:
                return -1
            score -= 10
        elif expected == "movie" and actual == "tv":
            return -1
        elif {expected, actual} <= {"ova", "ona", "special"}:
            score -= 3
        elif {expected, actual} <= {"tv", "ova", "ona"}:
            score -= 3
        else:
            return -1

    query_markers = franchise_disambiguators(title, title_en)
    cand_markers = franchise_disambiguators(*titles)
    extra_markers = cand_markers - query_markers
    extra_tokens = _extra_franchise_tokens(titles, title, title_en)

    if wants_series and is_feature:
        # TV (or ep≥2) must not latch onto franchise films / 1-ep packs.
        # Extra markers OR extra title tokens = different work in the franchise.
        if extra_markers or extra_tokens or actual == "movie" or eps_total <= 1:
            return -1
        score -= 12

    if extra_markers:
        # Candidate is a rebuild/film/OVA edition; query is the bare name.
        if wants_series or (expected is None and actual == "movie"):
            return -1
        score -= 8
    elif expected is None and actual == "movie" and not query_markers:
        # No kind from client: never latch a theatrical onto a bare franchise
        # title (exact or substring). Movie pages send kind=movie or markers.
        return -1

    cand_year = data.get("year")
    try:
        cy = int(cand_year) if cand_year is not None else None
    except (TypeError, ValueError):
        cy = None
    if year and cy:
        delta = abs(int(year) - cy)
        if delta == 0:
            score += 4
        elif delta <= 1:
            score += 1
        elif delta >= 3 and wants_series:
            # Series premiere years rarely drift 3+ years across the same
            # catalog row (Edgerunners 2026 ↛ 2022 S1; NGE 1995 ↛ Rebuild).
            return -1
        elif delta >= 5:
            # NGE 1995 vs Rebuild 2009/2021 — different works in the franchise.
            if expected is None and actual == "movie":
                return -1
            score -= 8

    # Episode span: reject catalogs that cannot contain the requested ep.
    ep_n = int(episode) if episode is not None else None
    if ep_n is not None and ep_n > 1 and eps_total > 0 and eps_total < ep_n:
        return -1

    if wants_series:
        if eps_total == 1:
            return -1
        if actual == "tv" and eps_total >= 2:
            score += 2
            # Prefer a full cour / long-runner over a 2-ep teaser row.
            if eps_total >= 12:
                score += 2
            elif eps_total >= 6:
                score += 1
        if ep_n is not None and eps_total >= ep_n:
            score += 1
    elif expected == "movie" and actual == "movie":
        score += 2

    return score


def pick_anilibria_search_item(
    items: list[Any],
    title: str,
    title_en: Optional[str] = None,
    *,
    kind: Optional[str] = None,
    year: Optional[int] = None,
    episode: Optional[int] = None,
    min_score: int = MIN_TITLE_MATCH_SCORE,
) -> tuple[Optional[Any], int]:
    """Pick best AniLibria search hit; never accept below min_score."""
    best_item = None
    best_sc = -1
    for item in items:
        data = getattr(item, "data", None)
        if not isinstance(data, dict):
            continue
        sc = anilibria_match_score(
            data,
            title,
            title_en,
            kind=kind,
            year=year,
            episode=episode,
        )
        if sc > best_sc:
            best_sc = sc
            best_item = item
    if best_item is None or best_sc < min_score:
        return None, best_sc
    return best_item, best_sc


def _media_type(url: str) -> str:
    path = url.split("?")[0].lower()
    if path.endswith(".m3u8") or "manifest.m3u8" in path or ":hls:" in path:
        return "hls"
    if path.endswith(".mp4") or path.endswith(".m4v"):
        return "mp4"
    return "hls"


def _quality_from_label(label: Any, default: int = 720) -> int:
    if isinstance(label, (int, float)) and int(label) > 0:
        return int(label)
    m = re.search(r"(\d{3,4})", str(label or ""))
    if m:
        return int(m.group(1))
    return default


def _source(
    provider: str,
    label: str,
    url: str,
    *,
    quality: int = 720,
    media_type: Optional[str] = None,
    voice: Optional[str] = None,
    confidence: Optional[float] = None,
) -> dict[str, Any]:
    abs_url = _abs_url(url) or url
    kind = media_type or _media_type(abs_url)
    out: dict[str, Any] = {
        "provider": provider,
        "label": label,
        "quality": quality,
        "type": kind,
        "hlsUrl": abs_url,
    }
    voice_label = (voice or "").strip() or None
    if voice_label:
        out["voiceLabel"] = voice_label
        out["translation"] = voice_label
    if confidence is not None:
        out["confidence"] = float(confidence)
    return out


def _iframe_source(
    provider: str,
    label: str,
    url: str,
    *,
    voice: Optional[str] = None,
    confidence: Optional[float] = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "provider": provider,
        "label": label,
        "quality": 0,
        "type": "iframe",
        "hlsUrl": _abs_url(url) or url,
    }
    voice_label = (voice or "").strip() or None
    if voice_label:
        out["voiceLabel"] = voice_label
        out["translation"] = voice_label
    if confidence is not None:
        out["confidence"] = float(confidence)
    return out


def _dedupe_sources(sources: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for s in sources:
        key = f"{s.get('provider')}|{s.get('voiceLabel') or ''}|{s.get('quality')}|{s.get('type')}|{s.get('hlsUrl')}"
        if key in seen:
            continue
        seen.add(key)
        out.append(s)
    return out


def _empty(provider: str, **extra: Any) -> dict[str, Any]:
    payload = {"found": False, "sources": [], "release": None, "provider": provider}
    payload.update(extra)
    return payload


def _has_direct(sources: list[dict[str, Any]]) -> bool:
    return any(s.get("type") != "iframe" for s in sources)


def prefer_direct(sources: list[dict[str, Any]]) -> list[dict[str, Any]]:
    direct = [s for s in sources if s.get("type") != "iframe"]
    return direct or sources


# ── Alloha ───────────────────────────────────────────────────────────────────


def _alloha_pick_episode(
    data: dict[str, Any],
    episode: int,
    *,
    season_hint: Optional[int] = None,
) -> tuple[list[dict[str, Any]], Optional[str]]:
    """Return sources for exactly ``episode`` from an Alloha season map.

    Alloha payloads often contain a title-level iframe or URLs for several
    episodes. They are not episode-specific and must never be used as a
    fallback: doing so can make a request for episode 9 play episode 6.
    Prefer the season that matches the title (S4) over season 1 of the
    franchise — otherwise S4 ep 10 plays S1 ep 10.
    """
    sources: list[dict[str, Any]] = []
    iframe: Optional[str] = None

    seasons = data.get("seasons")
    if isinstance(seasons, dict):
        # seasons may be {"1": {...}} or list-like values
        season_items = list(seasons.values()) if seasons else []
        if season_hint is not None:
            hinted = seasons.get(str(season_hint))
            if hinted is None and isinstance(season_hint, int):
                hinted = seasons.get(season_hint)
            if isinstance(hinted, dict):
                season_items = [hinted]
            elif len(seasons) == 1:
                only = next(iter(seasons.values()))
                season_items = [only] if isinstance(only, dict) else []
            else:
                season_items = []
        else:
            ordered = []
            if "1" in seasons:
                ordered.append(seasons["1"])
            for k, v in seasons.items():
                if str(k) == "1":
                    continue
                ordered.append(v)
            season_items = ordered or season_items

        for season in season_items:
            if not isinstance(season, dict):
                continue
            episodes = season.get("episodes") or season.get("episode") or {}
            if isinstance(episodes, dict):
                ep_node = episodes.get(str(episode)) or episodes.get(episode)
            elif isinstance(episodes, list):
                ep_node = next(
                    (
                        e
                        for e in episodes
                        if isinstance(e, dict)
                        and int(e.get("episode") or e.get("ep") or 0) == episode
                    ),
                    None,
                )
            else:
                ep_node = None
            if not ep_node:
                continue
            # translation map
            translations = (
                ep_node.get("translation")
                if isinstance(ep_node, dict)
                else None
            ) or (ep_node if isinstance(ep_node, dict) else {})
            if isinstance(translations, dict) and "iframe" not in translations:
                for tr in translations.values():
                    if not isinstance(tr, dict):
                        continue
                    name = (
                        tr.get("translation")
                        or tr.get("name")
                        or tr.get("translator")
                        or tr.get("voice")
                        or "Alloha"
                    )
                    name = str(name).strip() or "Alloha"
                    for key in ("hls", "file", "source", "video", "url", "link"):
                        val = tr.get(key)
                        if isinstance(val, str) and val.startswith(("http", "//")):
                            if ".m3u8" in val or ".mp4" in val or "hls" in key:
                                sources.append(
                                    _source(
                                        "alloha",
                                        f"Alloha {name}",
                                        val,
                                        quality=_quality_from_label(tr.get("quality")),
                                        voice=name,
                                    )
                                )
                    iframe_url = tr.get("iframe")
                    if isinstance(iframe_url, str) and iframe_url.startswith(("http", "//")):
                        iframe = iframe or iframe_url
                        sources.append(
                            _iframe_source(
                                "alloha",
                                f"Alloha {name} (iframe)",
                                iframe_url,
                                voice=name,
                            )
                        )
            elif isinstance(ep_node, dict):
                iframe_url = ep_node.get("iframe")
                if isinstance(iframe_url, str):
                    iframe = iframe or iframe_url
            if sources or iframe:
                break

    return sources, iframe


def _alloha_direct_streams(
    token_movie: str,
    translation: str,
    season: int,
    episode: int,
    *,
    voice: Optional[str] = None,
) -> list[dict[str, Any]]:
    secret = alloha_secret()
    if not secret or not token_movie:
        return []
    qs = {
        "secret_token": secret,
        "token_movie": token_movie,
        "translation": translation,
        "ip": "127.0.0.1",
    }
    if season > 0:
        qs["season"] = str(season)
    if episode > 0:
        qs["episode"] = str(episode)
    url = f"{ALLOHA_DIRECT}/direct?{urllib.parse.urlencode(qs)}"
    try:
        root = _http_json(url)
    except Exception:
        return []
    data = (root or {}).get("data") if isinstance(root, dict) else None
    if not isinstance(data, dict):
        return []
    file_obj = data.get("file") if isinstance(data.get("file"), dict) else data
    sources: list[dict[str, Any]] = []
    voice_label = (voice or "").strip() or None
    hls_sources = file_obj.get("hlsSource") if isinstance(file_obj, dict) else None
    if isinstance(hls_sources, list):
        for block in hls_sources:
            if not isinstance(block, dict):
                continue
            quality_map = block.get("quality") or {}
            if not isinstance(quality_map, dict):
                continue
            for q, link in quality_map.items():
                if isinstance(link, str) and link.startswith(("http", "//")):
                    qn = _quality_from_label(q)
                    label = (
                        f"Alloha {voice_label} {qn}p"
                        if voice_label
                        else f"Alloha {qn}p"
                    )
                    sources.append(
                        _source(
                            "alloha",
                            label,
                            link,
                            quality=qn,
                            media_type="hls",
                            voice=voice_label,
                        )
                    )
            if sources and block.get("default"):
                break
    sources.sort(key=lambda s: int(s.get("quality") or 0), reverse=True)
    return sources


def _alloha_episode_translations(
    data: dict[str, Any], episode: int
) -> list[tuple[str, str]]:
    """Return [(translation_id, voice_name), ...] for the episode."""
    out: list[tuple[str, str]] = []
    seasons = data.get("seasons")
    if not isinstance(seasons, dict):
        return out
    ordered: list[Any] = []
    if "1" in seasons:
        ordered.append(seasons["1"])
    for k, v in seasons.items():
        if k == "1":
            continue
        ordered.append(v)
    for season in ordered:
        if not isinstance(season, dict):
            continue
        episodes = season.get("episodes") or season.get("episode") or {}
        if isinstance(episodes, dict):
            ep_node = episodes.get(str(episode)) or episodes.get(episode)
        elif isinstance(episodes, list):
            ep_node = next(
                (
                    e
                    for e in episodes
                    if isinstance(e, dict)
                    and int(e.get("episode") or e.get("ep") or 0) == episode
                ),
                None,
            )
        else:
            ep_node = None
        if not isinstance(ep_node, dict):
            continue
        tr = ep_node.get("translation")
        if not isinstance(tr, dict) or not tr:
            continue
        for key, val in tr.items():
            if not isinstance(val, dict):
                continue
            name = (
                val.get("translation")
                or val.get("name")
                or val.get("translator")
                or val.get("voice")
                or str(key)
            )
            tid = str(val.get("id") or key)
            out.append((tid, str(name).strip() or tid))
        if out:
            break
    return out


def resolve_alloha(
    title: str,
    episode: int,
    title_en: Optional[str] = None,
    kinopoisk_id: Optional[int] = None,
    shikimori_id: Optional[str] = None,
) -> dict[str, Any]:
    token = alloha_token()
    if not token:
        return _empty("alloha", error="missing_token")

    queries: list[dict[str, str]] = []
    if kinopoisk_id:
        queries.append({"token": token, "kp": str(kinopoisk_id)})
    if shikimori_id:
        # Alloha accepts shiki / id_shiki on some mirrors — try both id-first.
        queries.append({"token": token, "shiki": str(shikimori_id)})
        queries.append({"token": token, "id_shiki": str(shikimori_id)})
    for name in _title_queries(title, title_en):
        queries.append({"token": token, "name": name})

    data = None
    for params in queries:
        try:
            root = _http_json(f"{ALLOHA_API}/?{urllib.parse.urlencode(params)}")
        except Exception:
            continue
        if not isinstance(root, dict):
            continue
        payload = root.get("data")
        candidates: list[dict[str, Any]] = []
        if isinstance(payload, dict) and payload:
            candidates = [payload]
        elif isinstance(payload, list):
            candidates = [p for p in payload if isinstance(p, dict)]
        # Shikimori id lookups are strictly per-season and authoritative.
        # KP (kinopoisk_id) covers entire franchises — multiple seasons can share one KP id,
        # so we still validate title similarity even for KP hits to avoid cross-title leakage.
        by_shiki_id = "shiki" in params or "id_shiki" in params
        by_kp = "kp" in params and not by_shiki_id
        for cand in candidates:
            cand_titles = [cand.get("name"), cand.get("original_name"), cand.get("alternative_name")]
            if by_shiki_id:
                # Shikimori-id hit: trust, no title check needed.
                data = cand
                break
            elif by_kp:
                # KP hit: require title similarity — franchises share KP ids.
                if title_match_ok(cand_titles, title, title_en):
                    data = cand
                    break
            else:
                # Name search: must pass title score.
                if title_match_ok(cand_titles, title, title_en):
                    data = cand
                    break
        if data:
            break

    if not data:
        return _empty("alloha")

    release = {
        "id": data.get("id_kp") or data.get("id") or 0,
        "title": data.get("name") or title,
        "title_en": data.get("original_name") or title_en,
        "poster": data.get("poster"),
        "episodes_total": alloha_payload_episodes_total(data),
    }

    # Prefer paid direct HLS when secret is configured — fetch every озвучка.
    season_n = _season_hint(title, title_en)
    token_movie = str(data.get("token_movie") or data.get("token") or "")
    if token_movie and alloha_secret():
        translations = _alloha_episode_translations(data, episode)
        direct_all: list[dict[str, Any]] = []
        for tr_id, tr_name in translations:
            direct_all.extend(
                _alloha_direct_streams(
                    token_movie, tr_id, season_n or 1, episode, voice=tr_name
                )
            )
        direct_all = _dedupe_sources(direct_all)
        if direct_all:
            direct_all.sort(key=lambda s: int(s.get("quality") or 0), reverse=True)
            return {
                "found": True,
                "provider": "alloha",
                "release": release,
                "episode": episode,
                "sources": direct_all,
            }

    sources, iframe = _alloha_pick_episode(data, episode, season_hint=season_n)
    sources = prefer_direct(sources)
    if not sources and iframe:
        sources = [_iframe_source("alloha", "Alloha (iframe)", iframe)]
    if not sources:
        return {
            "found": True,
            "provider": "alloha",
            "release": release,
            "episode": episode,
            "sources": [],
            "error": "episode_not_found",
        }
    return {
        "found": True,
        "provider": "alloha",
        "release": release,
        "episode": episode,
        "sources": _dedupe_sources(sources),
    }


# ── Collaps ──────────────────────────────────────────────────────────────────


_HLS_RE = re.compile(r'hls:\s*"?(https?://[^"\s]+\.m3u8[^"\s]*)"?', re.I)
_DASH_RE = re.compile(r'dash[a]?:\s*"?(https?://[^"\s]+\.mp[^"\s]*)"?', re.I)


def _collaps_extract_embed(kinopoisk_id: int, episode: int) -> list[dict[str, Any]]:
    url = f"{COLLAPS_API}/embed/kp/{kinopoisk_id}"
    try:
        html = _http_text(
            url,
            headers={"Referer": "https://kinokrad.my/", "Origin": "https://kinokrad.my"},
        )
    except Exception:
        return []

    sources: list[dict[str, Any]] = []
    # Serial JSON blob: seasons:[{season, episodes:[{episode,hls,...}]}]
    m = re.search(r"seasons:\s*(\[\{.*?\}\])\s*[,;]", html, re.S)
    if m:
        try:
            seasons = json.loads(m.group(1))
        except json.JSONDecodeError:
            seasons = None
        if isinstance(seasons, list):
            for season in seasons:
                if not isinstance(season, dict):
                    continue
                for ep in season.get("episodes") or []:
                    if not isinstance(ep, dict):
                        continue
                    try:
                        ep_n = int(float(ep.get("episode") or 0))
                    except (TypeError, ValueError):
                        continue
                    if ep_n != int(episode):
                        continue
                    stream = ep.get("hls") or ep.get("dasha") or ep.get("dash")
                    if isinstance(stream, str) and stream.startswith("http"):
                        voice = (
                            ep.get("translator")
                            or ep.get("translation")
                            or ep.get("voice")
                            or ep.get("studio")
                            or "Collaps"
                        )
                        sources.append(
                            _source(
                                "collaps",
                                f"Collaps {ep_n}",
                                stream.replace("\\u0026", "&"),
                                quality=720,
                                media_type="hls" if ".m3u" in stream else "mp4",
                                voice=str(voice).strip() or "Collaps",
                            )
                        )
            if sources:
                return sources

    hls = _HLS_RE.search(html)
    if hls:
        sources.append(
            _source("collaps", "Collaps", hls.group(1).replace("\\u0026", "&"), media_type="hls")
        )
    dash = _DASH_RE.search(html)
    if dash:
        sources.append(
            _source("collaps", "Collaps DASH", dash.group(1).replace("\\u0026", "&"), media_type="mp4")
        )
    return sources


def resolve_collaps(
    title: str,
    episode: int,
    title_en: Optional[str] = None,
    kinopoisk_id: Optional[int] = None,
) -> dict[str, Any]:
    token = collaps_token()
    if not token:
        return _empty("collaps", error="missing_token")

    kp = kinopoisk_id
    release_title = title
    poster = None

    if not kp:
        # name search via list endpoint (title variants for season naming)
        for q in _title_queries(title_en, title):
            params = urllib.parse.urlencode(
                {"token": token, "name": q, "type": "serials", "limit": 10}
            )
            try:
                root = _http_json(f"{COLLAPS_API}/list?{params}")
            except Exception:
                # some deployments use /search
                try:
                    root = _http_json(
                        f"{COLLAPS_API}/search?{urllib.parse.urlencode({'token': token, 'name': q})}"
                    )
                except Exception:
                    continue
            results = None
            if isinstance(root, dict):
                results = root.get("results") or root.get("data") or root.get("items")
            if isinstance(results, list) and results:
                best_row: Optional[dict[str, Any]] = None
                best_sc = -1
                for row in results:
                    if not isinstance(row, dict):
                        continue
                    sc = best_title_score(
                        [
                            row.get("name"),
                            row.get("title"),
                            row.get("original_name"),
                            row.get("name_eng"),
                        ],
                        title,
                        title_en,
                    )
                    if sc > best_sc:
                        best_sc = sc
                        best_row = row
                if best_row is None or best_sc < MIN_TITLE_MATCH_SCORE:
                    continue
                kp = best_row.get("kinopoisk_id") or best_row.get("kp_id") or best_row.get("id")
                release_title = best_row.get("name") or best_row.get("title") or title
                poster = best_row.get("poster") or best_row.get("icon")
                try:
                    kp = int(kp) if kp else None
                except (TypeError, ValueError):
                    kp = None
                if kp:
                    break

    if not kp:
        return _empty("collaps")

    # franchise details may include iframe/hls per episode
    sources: list[dict[str, Any]] = []
    try:
        details = _http_json(
            f"{COLLAPS_API}/franchise/details?{urllib.parse.urlencode({'token': token, 'kinopoisk_id': kp})}"
        )
    except Exception:
        details = None

    if isinstance(details, dict):
        seasons = details.get("seasons") or []
        if isinstance(seasons, list):
            for season in seasons:
                if not isinstance(season, dict):
                    continue
                for ep in season.get("episodes") or []:
                    if not isinstance(ep, dict):
                        continue
                    try:
                        ep_n = int(float(ep.get("episode") or 0))
                    except (TypeError, ValueError):
                        continue
                    if ep_n != int(episode):
                        continue
                    for key in ("hls", "iframe", "link", "url", "file"):
                        val = ep.get(key)
                        if not isinstance(val, str):
                            continue
                        abs_u = _abs_url(val) or val
                        voice = (
                            ep.get("translator")
                            or ep.get("translation")
                            or ep.get("voice")
                            or ep.get("studio")
                            or "Collaps"
                        )
                        voice_s = str(voice).strip() or "Collaps"
                        if ".m3u8" in abs_u or key == "hls":
                            sources.append(
                                _source(
                                    "collaps",
                                    f"Collaps {ep_n}",
                                    abs_u,
                                    media_type="hls",
                                    voice=voice_s,
                                )
                            )
                        elif key == "iframe":
                            sources.append(
                                _iframe_source(
                                    "collaps",
                                    f"Collaps {ep_n} (iframe)",
                                    abs_u,
                                    voice=voice_s,
                                )
                            )

    if not _has_direct(sources):
        embed_sources = _collaps_extract_embed(int(kp), episode)
        if embed_sources:
            sources = embed_sources + [s for s in sources if s.get("type") == "iframe"]

    sources = prefer_direct(sources)
    release = {
        "id": int(kp),
        "title": release_title,
        "title_en": title_en,
        "poster": poster,
        "episodes_total": None,
    }
    if not sources:
        return {
            "found": True,
            "provider": "collaps",
            "release": release,
            "episode": episode,
            "sources": [],
            "error": "episode_not_found",
        }
    return {
        "found": True,
        "provider": "collaps",
        "release": release,
        "episode": episode,
        "sources": sources,
    }


# ── Kodik (reserve) ──────────────────────────────────────────────────────────


_ROT18 = str.maketrans(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    "STUVWXYZABCDEFGHIJKLMNOPQRstuvwxyzabcdefghijklmnopqr",
)

# Last connectivity diagnostic (never includes token value).
_KODIK_LAST_ERROR: Optional[str] = None


def _kodik_decode_src(src: str) -> str:
    if src.startswith("//") or src.startswith("http"):
        return src
    # ROT18 letter cipher used by Kodik player payloads
    decoded = src.translate(_ROT18)
    try:
        pad = "=" * ((4 - len(decoded) % 4) % 4)
        raw = base64.b64decode(decoded.replace("-", "+").replace("_", "/") + pad)
        return raw.decode("utf-8", "replace")
    except Exception:
        return src


def _kodik_api_get(path_qs: str) -> Optional[dict[str, Any]]:
    """GET Kodik API path across mirror hosts. Sets _KODIK_LAST_ERROR on total miss."""
    global _KODIK_LAST_ERROR
    token = kodik_token()
    if not token:
        _KODIK_LAST_ERROR = "missing_token"
        return None
    sep = "&" if "?" in path_qs else "?"
    errors: list[str] = []
    for host in _kodik_api_hosts():
        url = f"{host}{path_qs}{sep}token={urllib.parse.quote(token)}"
        try:
            data = _http_json(url, timeout=KODIK_API_TIMEOUT)
            if not isinstance(data, dict):
                errors.append(f"{host}:non_object")
                continue
            if data.get("error"):
                err_s = str(data.get("error")).lower()
                detail = (
                    "invalid_token"
                    if ("токен" in err_s or "token" in err_s)
                    else "api_error"
                )
                errors.append(f"{host}:{detail}")
                continue
            _KODIK_LAST_ERROR = None
            return data
        except urllib.error.HTTPError as e:
            # Invalid token commonly returns HTTP 500 + JSON {"error":"…токен"}
            # Unsupported params (e.g. page=) also return 500 with a message.
            detail = f"http_{e.code}"
            try:
                body = e.read(400).decode("utf-8", "replace")
                parsed = json.loads(body) if body else {}
                if isinstance(parsed, dict) and parsed.get("error"):
                    err_s = str(parsed["error"]).lower()
                    if "токен" in err_s or "token" in err_s:
                        detail = "invalid_token"
                    elif "page" in err_s:
                        detail = "unsupported_page_param"
                    elif "next" in err_s or "prev" in err_s:
                        detail = "bad_cursor"
                    else:
                        detail = "api_error"
            except Exception:
                pass
            errors.append(f"{host}:{detail}")
        except urllib.error.URLError as e:
            reason = getattr(e, "reason", e)
            errors.append(f"{host}:dns_or_net({type(reason).__name__})")
        except Exception as e:
            errors.append(f"{host}:{type(e).__name__}")
    _KODIK_LAST_ERROR = "; ".join(errors)[:400] if errors else "unreachable"
    return None


def _kodik_translation_meta(item: dict[str, Any]) -> tuple[str, str]:
    """Return (title, type) from a Kodik search/list item."""
    tr = item.get("translation")
    if isinstance(tr, dict):
        name = tr.get("title") or tr.get("name") or tr.get("translator") or ""
        ttype = str(tr.get("type") or "").strip().lower()
        return str(name).strip(), ttype
    if isinstance(tr, str) and tr.strip():
        return tr.strip(), ""
    for key in ("translator", "voice", "translation_title"):
        val = item.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip(), ""
    return "", ""


def _kodik_is_jp_subs(item: dict[str, Any]) -> bool:
    """True for Japanese audio + subtitles tracks (Kodik type=subtitles / SUB titles)."""
    name, ttype = _kodik_translation_meta(item)
    if ttype in ("subtitles", "sub", "subs", "subtitle"):
        return True
    n = name.lower()
    if re.search(r"субтитр|\.subtitles\b|\bsubs?\b|\bsub\b", n, re.I):
        return True
    if "япон" in n and "суб" in n:
        return True
    return False


def _kodik_voice_label(item: dict[str, Any]) -> str:
    name, _ttype = _kodik_translation_meta(item)
    if _kodik_is_jp_subs(item):
        return JP_SUB_VOICE_LABEL
    return name


def _kodik_title_match(
    item: dict[str, Any],
    title: str,
    title_en: Optional[str],
    *,
    min_score: int = KODIK_MIN_TITLE_MATCH_SCORE,
) -> bool:
    if not (title or "").strip() and not (title_en or "").strip():
        return True
    return title_match_ok(
        [item.get("title"), item.get("title_orig")],
        title,
        title_en,
        min_score=min_score,
    )


def _kodik_item_year(item: dict[str, Any]) -> Optional[int]:
    md = item.get("material_data")
    if isinstance(md, dict):
        for key in ("year", "anime_year", "aired_at", "released_at"):
            raw = md.get(key)
            if raw is None:
                continue
            if isinstance(raw, (int, float)):
                y = int(raw)
                return y if 1900 <= y <= 2100 else None
            m = re.search(r"(19|20)\d{2}", str(raw))
            if m:
                return int(m.group(0))
    for key in ("year", "anime_year"):
        n = _int_positive(item.get(key))
        if n and 1900 <= n <= 2100:
            return n
    return None


def _kodik_item_kind(item: dict[str, Any]) -> Optional[str]:
    raw = str(item.get("type") or item.get("content_type") or "").strip().lower()
    if "serial" in raw or raw in {"anime-serial", "foreign-serial"}:
        return "tv"
    if raw in {"anime", "foreign-movie", "movie", "film"}:
        return "movie"
    md = item.get("material_data")
    if isinstance(md, dict):
        animetype = str(md.get("anime_kind") or md.get("kind") or "").strip().lower()
        return normalize_media_kind(animetype)
    return None


def _kodik_match_confidence(score: int) -> float:
    """Map title score → 0–1 confidence for player ranking (never omit on medium)."""
    if score >= 20:
        return 0.85
    if score >= 14:
        return 0.72
    if score >= 10:
        return 0.62
    if score >= KODIK_MIN_TITLE_MATCH_SCORE:
        return 0.52
    return 0.35


def _kodik_normalize_player_link(player_link: str) -> Optional[str]:
    """Force https + preferred player host when regional DNS blocks kodik.info/aniqit."""
    link = _abs_url(player_link)
    if not link:
        return None
    parsed = urllib.parse.urlparse(link)
    host = (parsed.netloc or "").lower()
    if host in (
        "kodik.info",
        "www.kodik.info",
        "aniqit.com",
        "www.aniqit.com",
        "kodik.biz",
        "www.kodik.biz",
    ):
        parsed = parsed._replace(netloc=KODIK_PLAYER_PREFERRED, scheme="https")
        return urllib.parse.urlunparse(parsed)
    return link


def _kodik_parse_player_path(link: str) -> Optional[tuple[str, str, str, str]]:
    """Parse //host/{type}/{id}/{hash}/{quality} → (linkhost, type, id, hash)."""
    parsed = urllib.parse.urlparse(link)
    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) < 3:
        return None
    vtype, vid, vhash = parts[0], parts[1], parts[2]
    if not vid.isdigit() or len(vhash) < 8:
        return None
    linkhost = f"{parsed.scheme or 'https'}://{parsed.netloc}"
    return linkhost, vtype, vid, vhash


def _kodik_links_from_payload(raw: str) -> dict[str, list[Any]]:
    try:
        data = json.loads(raw)
    except Exception:
        data = None
    if isinstance(data, dict) and isinstance(data.get("links"), dict):
        return data["links"]
    out: dict[str, list[Any]] = {}
    for qm, sm in re.findall(r'"(\d+)p?"\s*:\s*\[\s*\{\s*"src"\s*:\s*"([^"]+)"', raw):
        out.setdefault(qm, []).append({"src": sm})
    return out


def _kodik_extract_streams(
    player_link: str, *, voice: Optional[str] = None
) -> list[dict[str, Any]]:
    """Prefer direct HLS/MP4 via GET /ftor (current player); iframe only upstream."""
    link = _kodik_normalize_player_link(player_link)
    if not link:
        return []
    parsed_path = _kodik_parse_player_path(link)
    if not parsed_path:
        return []
    linkhost, vtype, vid, vhash = parsed_path
    stream_timeout = max(2.0, min(KODIK_STREAM_TIMEOUT, KODIK_API_TIMEOUT))

    # Fast path: current player serves links via GET /ftor?type&id&hash.
    # Avoid per-dub HTML/JS round-trips unless the fast path fails.
    endpoints = ["/ftor", "/kor"]
    qs = urllib.parse.urlencode({"type": vtype, "id": vid, "hash": vhash})
    raw: Optional[str] = None
    for ep in endpoints:
        try:
            cand = _http_text(
                f"{linkhost}{ep}?{qs}",
                headers={
                    "Referer": link,
                    "Origin": linkhost,
                    "Accept": "application/json,*/*",
                },
                timeout=stream_timeout,
            )
            if cand and ("links" in cand or re.search(r'"\d+p?"\s*:', cand)):
                raw = cand
                break
        except Exception:
            continue

    if not raw:
        # Slow path: discover atob endpoint from player_single chunk.
        # Cap hard — callers prefer iframe over multi-second JS archaeology.
        try:
            html = _http_text(
                link,
                headers={"Referer": f"{linkhost}/"},
                timeout=stream_timeout,
            )
            js_m = re.search(
                r'src="(/(?:assets/js/)?app\.player(?:_single)?[^"]+\.js)"', html
            )
            if js_m:
                js = _http_text(
                    f"{linkhost}/{js_m.group(1).lstrip('/')}",
                    timeout=stream_timeout,
                )
                m = re.search(r'type:"POST",url:atob\("([^"]+)"\)', js)
                if m:
                    ep = base64.b64decode(m.group(1)).decode("utf-8", "replace")
                    if ep.startswith("/") and ep not in endpoints:
                        endpoints.insert(0, ep)
            for ep in endpoints:
                try:
                    cand = _http_text(
                        f"{linkhost}{ep}?{qs}",
                        headers={
                            "Referer": link,
                            "Origin": linkhost,
                            "Accept": "application/json,*/*",
                        },
                        timeout=stream_timeout,
                    )
                    if cand and ("links" in cand or re.search(r'"\d+p?"\s*:', cand)):
                        raw = cand
                        break
                except Exception:
                    continue
        except Exception:
            pass

    if not raw:
        return []

    voice_label = (voice or "").strip() or None
    sources: list[dict[str, Any]] = []
    for qm, arr in _kodik_links_from_payload(raw).items():
        if not isinstance(arr, list):
            continue
        try:
            qn = int(re.sub(r"\D", "", str(qm)) or "0")
        except Exception:
            qn = 0
        if qn <= 0:
            continue
        for entry in arr:
            src = entry.get("src") if isinstance(entry, dict) else None
            if not isinstance(src, str) or not src.strip():
                continue
            decoded = _kodik_decode_src(src.replace("\\/", "/"))
            abs_u = _abs_url(decoded)
            if not abs_u:
                continue
            label = (
                f"Kodik {voice_label} {qn}p" if voice_label else f"Kodik {qn}p"
            )
            sources.append(
                _source(
                    "kodik",
                    label,
                    abs_u,
                    quality=qn,
                    media_type="hls" if "m3u8" in abs_u else "mp4",
                    voice=voice_label,
                )
            )
    sources.sort(key=lambda s: int(s.get("quality") or 0), reverse=True)

    # Kodik sometimes returns the same CDN URL under multiple quality labels
    # (e.g. 720p and 480p both point to the same manifest). Deduplicate by URL,
    # keeping only the first occurrence (highest quality after the sort above).
    seen_urls: set[str] = set()
    deduped: list[dict[str, Any]] = []
    for s in sources:
        url = (s.get("hlsUrl") or "").split("?")[0]
        if url and url in seen_urls:
            continue
        seen_urls.add(url)
        deduped.append(s)
    return deduped


def _kodik_season_episode_link(season: dict[str, Any], episode: int) -> Optional[str]:
    eps = season.get("episodes") or {}
    if not isinstance(eps, dict):
        return None
    link = eps.get(str(episode)) or eps.get(episode)
    if isinstance(link, str):
        return _kodik_normalize_player_link(link) or link
    if isinstance(link, dict) and isinstance(link.get("link"), str):
        return _kodik_normalize_player_link(link["link"]) or link["link"]
    return None


def _kodik_episode_link(
    item: dict[str, Any],
    episode: int,
    *,
    season_hint: Optional[int] = None,
) -> Optional[str]:
    seasons = item.get("seasons")
    if isinstance(seasons, dict) and seasons:
        # Prefer the matching season when the title encodes one (S3 / III).
        # Never steal ep N from another cour when a season hint is present
        # (S3 ep 10 → S1 ep 10 looks like a different anime).
        if season_hint is not None:
            hinted = seasons.get(str(season_hint)) or (
                seasons.get(season_hint) if season_hint in seasons else None
            )
            if isinstance(hinted, dict):
                link = _kodik_season_episode_link(hinted, episode)
                if link:
                    return link
            # Dedicated row for this cour: usually a single "1" season map.
            if len(seasons) == 1:
                only = next(iter(seasons.values()))
                if isinstance(only, dict):
                    return _kodik_season_episode_link(only, episode)
            return None
        s1 = seasons.get("1") or seasons.get(1)
        if isinstance(s1, dict):
            link = _kodik_season_episode_link(s1, episode)
            if link:
                return link
        # No season in the title: still find the episode on other season maps
        # (multi-cour franchise rows / continuous long-runners).
        def _season_key(key: Any) -> tuple[int, str]:
            try:
                return (0, f"{int(key):04d}")
            except (TypeError, ValueError):
                return (1, str(key))

        for sk in sorted(seasons.keys(), key=_season_key):
            if str(sk) == "1":
                continue
            season = seasons.get(sk)
            if not isinstance(season, dict):
                continue
            link = _kodik_season_episode_link(season, episode)
            if link:
                return link
        return None
    # Movies / single-file rows: only the top-level player link.
    if int(episode) == 1:
        top = item.get("link") if isinstance(item.get("link"), str) else None
        return _kodik_normalize_player_link(top) if top else None
    return None


def _kodik_item_has_episode(
    item: dict[str, Any],
    episode: int,
    *,
    season_hint: Optional[int] = None,
) -> bool:
    return _kodik_episode_link(item, episode, season_hint=season_hint) is not None


def kodik_item_episodes_total(item: dict[str, Any]) -> Optional[int]:
    """Best episode span for a Kodik serial row.

    Count only episodes that have a player link. Never inflate with Shikimori
    ``material_data.episodes_aired`` / planned ``episodes_total`` — the watch
    selector must match what our players actually have.
    """
    linked: list[int] = []
    seasons = item.get("seasons")
    if isinstance(seasons, dict):
        for season in seasons.values():
            if not isinstance(season, dict):
                continue
            eps = season.get("episodes") or {}
            if not isinstance(eps, dict):
                continue
            for ek, link in eps.items():
                n = _int_positive(ek)
                if n and link:
                    linked.append(n)
    if linked:
        return max(linked)
    # No per-episode links in the payload — weak provider signals only (not Shiki).
    for key in ("episodes_count", "last_episode"):
        n = _int_positive(item.get(key))
        if n:
            return n
    return None


def kodik_results_episodes_total(items: list[dict[str, Any]]) -> Optional[int]:
    """Max episode span across Kodik translation rows for the same title."""
    totals = [kodik_item_episodes_total(item) for item in items]
    positives = [t for t in totals if t]
    return max(positives) if positives else None


def alloha_payload_episodes_total(data: dict[str, Any]) -> Optional[int]:
    """Max episode number present in Alloha season maps."""
    totals: list[int] = []
    for key in ("episode_count", "episodes", "episodes_count", "last_episode"):
        n = _int_positive(data.get(key))
        if n:
            totals.append(n)
    seasons = data.get("seasons")
    if isinstance(seasons, dict):
        for season in seasons.values():
            if not isinstance(season, dict):
                continue
            episodes = season.get("episodes") or season.get("episode") or {}
            if isinstance(episodes, dict):
                for ek in episodes.keys():
                    n = _int_positive(ek)
                    if n:
                        totals.append(n)
            elif isinstance(episodes, list):
                for ep in episodes:
                    if not isinstance(ep, dict):
                        continue
                    n = _int_positive(ep.get("episode") or ep.get("ep"))
                    if n:
                        totals.append(n)
    return max(totals) if totals else None


def merge_episodes_total(*values: Any) -> Optional[int]:
    positives = [_int_positive(v) for v in values]
    nums = [n for n in positives if n]
    return max(nums) if nums else None


def playable_episode_spans(
    al_ordinals: list[int],
    fallback_spans: Any,
) -> dict[str, int]:
    """Per-provider last episode that has a player (AniLibria listed ordinals,
    Kodik/Alloha/Collaps linked spans).

    Never includes AniLibria's declared/planned ``episodes_total`` or Shikimori
    counts: this is what the selector may offer, on every surface.
    """
    spans: dict[str, int] = {}
    if isinstance(fallback_spans, dict):
        for name, value in fallback_spans.items():
            n = _int_positive(value)
            if n and str(name) != "anilibria":
                spans[str(name)] = n
    listed = [n for n in (_int_positive(o) for o in al_ordinals or []) if n]
    if listed:
        spans["anilibria"] = max(listed)
    return spans


def resolve_kodik(
    title: str,
    episode: int,
    title_en: Optional[str] = None,
    shikimori_id: Optional[str] = None,
    *,
    year: Optional[int] = None,
    kind: Optional[str] = None,
    kodik_id: Optional[str] = None,
) -> dict[str, Any]:
    if not kodik_token():
        return _empty("kodik", error="missing_token")

    results: list[dict[str, Any]] = []
    by_shiki = False
    by_pin = False
    season = _season_hint(title, title_en)
    expected_kind = normalize_media_kind(kind)

    pin = (kodik_id or "").strip()
    if pin:
        # Admin override: try as Kodik id, then as shikimori_id.
        data = _kodik_api_get(
            "/search?"
            + urllib.parse.urlencode(
                {
                    "id": pin,
                    "with_episodes": "true",
                    "with_material_data": "true",
                    "limit": "20",
                }
            )
        )
        if data:
            batch = [r for r in (data.get("results") or []) if isinstance(r, dict)]
            if batch:
                results.extend(batch)
                by_pin = True
        if not results and pin.isdigit():
            data = _kodik_api_get(
                f"/search?shikimori_id={urllib.parse.quote(pin)}"
                f"&with_episodes=true&with_material_data=true&limit=50"
            )
            if data:
                batch = [r for r in (data.get("results") or []) if isinstance(r, dict)]
                if batch:
                    results.extend(batch)
                    by_pin = True
                    by_shiki = True

    if not results and shikimori_id:
        data = _kodik_api_get(
            f"/search?shikimori_id={urllib.parse.quote(str(shikimori_id))}"
            f"&with_episodes=true&with_material_data=true&limit=50"
        )
        if data:
            batch = [r for r in (data.get("results") or []) if isinstance(r, dict)]
            if batch:
                sid = str(shikimori_id)
                same = [r for r in batch if str(r.get("shikimori_id") or "") == sid]
                results.extend(same or batch)
                by_shiki = True

    if not results:
        # Prefer serials for TV; still allow anime movies when kind is movie.
        type_sets: list[str] = ["anime-serial,anime"]
        if expected_kind == "movie":
            type_sets = ["anime,anime-serial"]
        for q in _title_queries(title_en, title):
            for types in type_sets:
                data = _kodik_api_get(
                    "/search?"
                    + urllib.parse.urlencode(
                        {
                            "title": q,
                            "types": types,
                            "with_episodes": "true",
                            "with_material_data": "true",
                            "limit": "50",
                        }
                    )
                )
                if data:
                    results.extend(
                        [r for r in (data.get("results") or []) if isinstance(r, dict)]
                    )
                if results:
                    break
            if results:
                break

    if not results:
        return _empty("kodik", error=_KODIK_LAST_ERROR or "not_found")

    # Prefer anime-serial / anime with matching title + season.
    # Soft year/kind bonuses — never hard-reject a decent title hit.
    # Hard-drop rows whose title season disagrees (S1 query ↛ Edgerunners 2).
    picked: Optional[dict[str, Any]] = None
    best_key = (-1, 0, 0, 0, 0, 0)
    season_ok_results: list[dict[str, Any]] = []
    for item in results:
        t = item.get("title") or ""
        to = item.get("title_orig") or ""
        item_season = _season_hint(t, to)
        if not _seasons_compatible(season, item_season):
            continue
        season_ok_results.append(item)
        sc = max(
            _title_match_score(t, title, season),
            _title_match_score(to, title_en or title, season),
            _title_match_score(t, title_en or "", season) if title_en else -1,
            _title_match_score(to, title, season),
        )
        # Prefer the matching season, then rows that actually have this episode.
        season_fit = (
            1
            if season
            and (
                item_season == season
                or str(season) in (item.get("seasons") or {})
            )
            else 0
        )
        has_ep = 1 if _kodik_item_has_episode(item, episode, season_hint=season) else 0
        span = kodik_item_episodes_total(item) or 0
        year_fit = 0
        item_year = _kodik_item_year(item)
        if year and item_year:
            delta = abs(int(year) - item_year)
            if delta == 0:
                year_fit = 2
            elif delta <= 1:
                year_fit = 1
            elif delta >= 5:
                year_fit = -1
        kind_fit = 0
        item_kind = _kodik_item_kind(item)
        if expected_kind and item_kind:
            if expected_kind == item_kind:
                kind_fit = 1
            elif {expected_kind, item_kind} <= {"tv", "ova", "ona"}:
                kind_fit = 0
            else:
                kind_fit = -1
        ranked = (sc, season_fit, has_ep, year_fit, kind_fit, span)
        if ranked > best_key:
            best_key = ranked
            picked = item

    if not season_ok_results:
        return _empty("kodik", error="season_mismatch")

    match_score = int(best_key[0]) if picked else -1
    confidence = _kodik_match_confidence(match_score)

    if by_shiki or by_pin:
        # shikimori_id / admin pin are authoritative for the id, but still drop
        # rows whose title encodes a different cour (shared / wrong shiki tags).
        candidates = list(season_ok_results)
        if picked is None:
            picked = season_ok_results[0]
        confidence = max(confidence, 0.8 if by_shiki else 0.9)
    else:
        if not picked or match_score < KODIK_MIN_TITLE_MATCH_SCORE:
            return _empty("kodik", error="title_mismatch")
        matched = [
            r
            for r in season_ok_results
            if _kodik_title_match(r, title, title_en, min_score=KODIK_MIN_TITLE_MATCH_SCORE)
        ]
        candidates = matched or [picked]

    # Episode-bearing dubs first, then JP+subs — long-runners often split ranges
    # across translations (e.g. One Piece Shachiburi 1069+ vs earlier dubs).
    candidates.sort(
        key=lambda r: (
            0 if _kodik_item_has_episode(r, episode, season_hint=season) else 1,
            0 if _kodik_is_jp_subs(r) else 1,
        )
    )

    episodes_total = kodik_results_episodes_total(candidates) or kodik_item_episodes_total(
        picked
    )

    release = {
        "id": picked.get("shikimori_id") or 0,
        "title": picked.get("title") or title,
        "title_en": picked.get("title_orig") or title_en,
        "poster": (picked.get("material_data") or {}).get("anime_poster_url")
        if isinstance(picked.get("material_data"), dict)
        else None,
        "episodes_total": episodes_total,
    }

    # Collect unique episode player links first (cheap), then extract streams in
    # parallel with a hard cap — iframe fallback keeps resolve under the batch budget.
    pending: list[tuple[str, str]] = []  # (voice, ep_link)
    seen_links: set[str] = set()
    max_dubs = max(1, KODIK_MAX_DUBS)
    for item in candidates:
        if len(pending) >= max_dubs:
            break
        voice = _kodik_voice_label(item) or "Kodik"
        ep_link = _kodik_episode_link(item, episode, season_hint=season)
        if not ep_link:
            continue
        link_key = ep_link.split("?")[0]
        if link_key in seen_links:
            continue
        seen_links.add(link_key)
        pending.append((voice, ep_link))

    sources: list[dict[str, Any]] = []
    if pending:
        # Always seed iframes so a slow /ftor never yields an empty player.
        for voice, ep_link in pending:
            sources.append(
                _iframe_source(
                    "kodik",
                    f"Kodik {voice} (iframe)",
                    ep_link,
                    voice=voice,
                    confidence=confidence,
                )
            )

        def _extract_one(pair: tuple[str, str]) -> list[dict[str, Any]]:
            voice, ep_link = pair
            try:
                streams = _kodik_extract_streams(ep_link, voice=voice) or []
                for s in streams:
                    s["confidence"] = confidence
                return streams
            except Exception:
                return []

        workers = min(len(pending), max_dubs)
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for streams in pool.map(_extract_one, pending):
                if streams:
                    sources.extend(streams)

    sources = prefer_direct(_dedupe_sources(sources))
    if not sources:
        return {
            "found": True,
            "provider": "kodik",
            "release": release,
            "episode": episode,
            "sources": [],
            "error": "episode_not_found",
            "match_score": match_score,
        }
    return {
        "found": True,
        "provider": "kodik",
        "release": release,
        "episode": episode,
        "sources": sources,
        "match_score": match_score,
    }


# ── Chain ────────────────────────────────────────────────────────────────────


def try_fallbacks(
    title: str,
    episode: int,
    title_en: Optional[str] = None,
    shikimori_id: Optional[str] = None,
    kinopoisk_id: Optional[int] = None,
    allowed_providers: Optional[list[str]] = None,
    *,
    year: Optional[int] = None,
    kind: Optional[str] = None,
    kodik_id: Optional[str] = None,
) -> dict[str, Any]:
    """
    Collect secondary providers (always, not only after AniLibria miss):
    1 Kodik → 2 Collaps → 3 Alloha (last resort).

    Runs enabled providers in parallel with a short per-batch timeout so
    AniLibria-primary playback can still return quickly while extras enrich
    «Плеер» / «Озвучка». Prefer direct MP4/HLS; keep iframe only as last resort.

    allowed_providers: when set, only collect these providers (e.g. ["kodik"]).
    """
    collected: list[dict[str, Any]] = []
    iframe_only: list[dict[str, Any]] = []
    release: Optional[dict[str, Any]] = None
    providers_hit: list[str] = []
    providers_tried: list[str] = []
    providers_status: dict[str, str] = {}
    episodes_total: Optional[int] = None

    chain: list[tuple[str, Callable[[], dict[str, Any]]]] = []
    allowed = set(p.strip().lower() for p in (allowed_providers or [])) if allowed_providers else None
    if kodik_token() and (allowed is None or "kodik" in allowed):
        chain.append(
            (
                "kodik",
                lambda: resolve_kodik(
                    title,
                    episode,
                    title_en,
                    shikimori_id,
                    year=year,
                    kind=kind,
                    kodik_id=kodik_id,
                ),
            )
        )
    if collaps_token() and (allowed is None or "collaps" in allowed):
        chain.append(
            ("collaps", lambda: resolve_collaps(title, episode, title_en, kinopoisk_id))
        )
    if alloha_token() and (allowed is None or "alloha" in allowed):
        chain.append(
            (
                "alloha",
                lambda: resolve_alloha(
                    title, episode, title_en, kinopoisk_id, shikimori_id
                ),
            )
        )

    # Preserve chain order in providers_hit / merged list.
    results_by_name: dict[str, dict[str, Any]] = {}
    if chain:
        # Give Kodik-only installs enough headroom; Alloha/Collaps usually finish sooner.
        timeout = max(4.0, FALLBACK_PROVIDER_TIMEOUT)
        if any(name == "kodik" for name, _ in chain):
            # Kodik API + iframe seed often needs >6s; don't starve it when AL is fast.
            timeout = max(timeout, 10.0)
        if any(name == "kodik" for name, _ in chain) and len(chain) == 1:
            timeout = max(timeout, 12.0)
        pool = ThreadPoolExecutor(max_workers=len(chain))
        try:
            futures = {pool.submit(fn): name for name, fn in chain}
            try:
                for fut in as_completed(futures, timeout=timeout):
                    name = futures[fut]
                    try:
                        result = fut.result()
                    except Exception:
                        providers_status[name] = "fail"
                        continue
                    if isinstance(result, dict):
                        results_by_name[name] = result
            except FuturesTimeout:
                # Drain anything that finished just after the deadline.
                for fut, name in futures.items():
                    if name in results_by_name or not fut.done():
                        continue
                    try:
                        result = fut.result(timeout=0)
                    except Exception:
                        continue
                    if isinstance(result, dict):
                        results_by_name[name] = result
                # Last chance: if nothing playable yet, wait briefly on Kodik alone.
                # Also wait for Kodik when other providers returned but Kodik is still
                # running — AniLibria-primary pages need Kodik as an alternate.
                kodik_fut = next(
                    (f for f, n in futures.items() if n == "kodik"),
                    None,
                )
                if kodik_fut is not None and "kodik" not in results_by_name:
                    try:
                        result = kodik_fut.result(timeout=5.0)
                        if isinstance(result, dict):
                            results_by_name["kodik"] = result
                    except Exception:
                        providers_status["kodik"] = "timeout"
        finally:
            # Don't block resolve on slow providers past the budget.
            pool.shutdown(wait=False, cancel_futures=True)

    provider_spans: dict[str, int] = {}

    def _absorb_release(name: str, result: dict[str, Any]) -> None:
        nonlocal release, episodes_total
        rel = result.get("release")
        if isinstance(rel, dict):
            span = _int_positive(rel.get("episodes_total"))
            if span:
                provider_spans[name] = max(provider_spans.get(name, 0), span)
            if release is None:
                release = dict(rel)
            episodes_total = merge_episodes_total(
                episodes_total,
                rel.get("episodes_total"),
                (release or {}).get("episodes_total"),
            )
            if release is not None and episodes_total:
                release["episodes_total"] = episodes_total

    for name, _fn in chain:
        providers_tried.append(name)
        result = results_by_name.get(name)
        if not result:
            providers_status.setdefault(name, "miss")
            continue
        # Always harvest episode totals — even when this episode has no sources yet.
        _absorb_release(name, result)
        sources = result.get("sources") or []
        if not sources:
            err = str(result.get("error") or "no_sources")
            providers_status[name] = f"fail:{err}"
            continue
        providers_hit.append(name)
        providers_status[name] = "ok"
        if _has_direct(sources):
            collected.extend(prefer_direct(sources))
        else:
            iframe_only.extend(sources)

    meta = {
        "providers_tried": providers_tried,
        "providers_status": providers_status,
        "provider_spans": provider_spans,
    }

    if collected:
        merged = _dedupe_sources(collected)
        return {
            "found": True,
            "provider": merged[0].get("provider") or providers_hit[0],
            "providers": providers_hit,
            "release": release,
            "episode": episode,
            "sources": merged,
            "episodes_total": episodes_total,
            "fallback_of": "anilibria",
            **meta,
        }

    if iframe_only:
        merged = _dedupe_sources(iframe_only)
        return {
            "found": True,
            "provider": merged[0].get("provider") or providers_hit[0],
            "providers": providers_hit,
            "release": release,
            "episode": episode,
            "sources": merged,
            "episodes_total": episodes_total,
            "fallback_of": "anilibria",
            **meta,
        }

    if release and episodes_total:
        return {
            "found": True,
            "provider": "none",
            "providers": [],
            "release": release,
            "episode": episode,
            "sources": [],
            "episodes_total": episodes_total,
            "error": "episode_not_found",
            "fallback_of": "anilibria",
            **meta,
        }

    return {
        "found": False,
        "sources": [],
        "release": None,
        "provider": "none",
        "tried": [name for name, _ in chain],
        "episodes_total": episodes_total,
        **meta,
    }


def merge_provider_sources(
    primary: list[dict[str, Any]],
    secondary: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """AniLibria (or other primary) first, then extras — deduped."""
    return _dedupe_sources([*(primary or []), *(secondary or [])])


def health_flags() -> dict[str, Any]:
    return {
        "fallback_alloha": bool(alloha_token()),
        "fallback_collaps": bool(collaps_token()),
        "fallback_kodik": bool(kodik_token()),
        # Never expose token values — only presence
        "tokens": {
            "alloha": bool(alloha_token()),
            "alloha_secret": bool(alloha_secret()),
            "collaps": bool(collaps_token()),
            "kodik": bool(kodik_token()),
        },
        "alloha_api": ALLOHA_API,
        # Connectivity hint from last Kodik API attempt (no secrets).
        "kodik_last_error": _KODIK_LAST_ERROR,
        "kodik_api_hosts": list(_kodik_api_hosts()),
    }
