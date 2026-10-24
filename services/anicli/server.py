"""
ChetMedia bridge over anicli-api (AniLibria / Aniliberty public API primary).

Always collects secondary providers alongside AniLibria (parallel, timeout-bounded)
so the watch UI can switch «Плеер» even when AniLibria HLS works. Direct MP4/HLS
preferred — ad-skip; iframe last resort:
  1. Alloha (API / optional secret direct HLS)
  2. Kodik (reserve — API + stream extract; iframe last resort)

Tokens: KODIK_TOKEN / ALLOHA_TOKEN / ALLOHA_SECRET_TOKEN
loaded from process env or apps/web/.env.local (never commit real values).
"""

from __future__ import annotations

import os
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from anicli_api.source.anilibria import Extractor

from env_loader import load_local_env

# Load apps/web/.env.local before fallbacks reads KODIK_*/ALLOHA_*.
load_local_env()

from fallbacks import (
    health_flags,
    merge_episodes_total,
    merge_provider_sources,
    playable_episode_spans,
    pick_anilibria_search_item,
    try_fallbacks,
)
from unified_catalog import (
    get_unified_catalog,
    lookup_animevost,
    lookup_cached,
    unified_search,
    warm_unified_catalog,
)

app = FastAPI(title="ChetMedia anicli bridge", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

extractor = Extractor()


def _route_anilibria_via_proxy(client: Any) -> None:
    """Send only AniLibria hosts through ANILIBRIA_PROXY (e.g. socks5://127.0.0.1:40000).

    AniLibria answers datacenter IPs with a "queue accepted" stub; a WARP SOCKS
    proxy on the host gets real JSON. Unset = direct connection, as before.
    """
    proxy = (os.environ.get("ANILIBRIA_PROXY") or "").strip()
    if not proxy:
        return
    import httpx
    from httpx._utils import URLPattern

    transport = httpx.HTTPTransport(proxy=proxy)
    for host in ("aniliberty.top", "anilibria.top", "cdn.anilibria.top"):
        client._mounts[URLPattern(f"all://{host}")] = transport
    client._mounts = dict(sorted(client._mounts.items()))


_route_anilibria_via_proxy(extractor.http)

# AniLiberty / AniLibria serve posters as relative /storage/... paths.
POSTER_CDN = "https://aniliberty.top"


def _absolute_poster(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    if value.startswith("http://") or value.startswith("https://"):
        return value
    if value.startswith("//"):
        return f"https:{value}"
    if value.startswith("/"):
        return f"{POSTER_CDN}{value}"
    return f"{POSTER_CDN}/{value}"


def _image_src(image: Any) -> Optional[str]:
    """Prefer full-size CDN path (src), never thumbnail."""
    if not image:
        return None
    if isinstance(image, str):
        return image
    if not isinstance(image, dict):
        return None
    # Aniliberty Image: src ≈ preview (full), thumbnail is tiny (~18–200px).
    return (
        image.get("src")
        or image.get("preview")
        or (image.get("optimized") or {}).get("src")
        or (image.get("optimized") or {}).get("preview")
        or image.get("thumbnail")
    )


def _episode_preview_src(episode: dict[str, Any]) -> Optional[str]:
    return _absolute_poster(_image_src(episode.get("preview")))


def _normalize_ordinal(value: Any) -> Optional[float]:
    """AniLiberty ordinals may be int, float, or string (\"1\", \"1.0\")."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _absolute_hls(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    if value.startswith("http://") or value.startswith("https://"):
        return value
    if value.startswith("//"):
        return f"https:{value}"
    if value.startswith("/"):
        return f"https://cache-rfn.libria.fun{value}"
    return value


def _episode_out(ep: dict[str, Any]) -> dict[str, Any]:
    ord_f = _normalize_ordinal(ep.get("ordinal"))
    return {
        "ordinal": int(ord_f) if ord_f is not None else 0,
        "ordinal_raw": ord_f,
        "title": ep.get("name") or "Episode",
        "opening": ep.get("opening"),
        "ending": ep.get("ending"),
        "duration": ep.get("duration"),
        "preview": _episode_preview_src(ep),
        "hls_480": _absolute_hls(ep.get("hls_480")),
        "hls_720": _absolute_hls(ep.get("hls_720")),
        "hls_1080": _absolute_hls(ep.get("hls_1080")),
    }


def _episodes_total(data: dict[str, Any], episodes: list[dict[str, Any]]) -> Optional[int]:
    declared = data.get("episodes_total") or data.get("episodes_count")
    try:
        if declared is not None and int(declared) > 0:
            return int(declared)
    except (TypeError, ValueError):
        pass
    ordinals = [
        int(ep["ordinal"])
        for ep in episodes
        if isinstance(ep, dict) and int(ep.get("ordinal") or 0) > 0
    ]
    if ordinals:
        return max(len(ordinals), max(ordinals))
    return None


def _backdrop_from_release(data: dict[str, Any]) -> Optional[str]:
    """Landscape hero art: first episode preview (~1920×1080) when present."""
    for key in ("banner", "wallpaper", "backdrop"):
        raw = _image_src(data.get(key))
        if raw:
            return _absolute_poster(raw)
    episodes = data.get("episodes") or []
    for ep in episodes:
        if not isinstance(ep, dict):
            continue
        preview = _episode_preview_src(ep)
        if preview:
            return preview
    return None


def _release_card(
    data: dict[str, Any],
    *,
    backdrop: Optional[str] = None,
    episodes_override: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    name = data.get("name") or {}
    if isinstance(name, str):
        name = {"main": name, "english": data.get("name_english")}
    raw_poster = _image_src(data.get("poster"))
    resolved_backdrop = backdrop if backdrop is not None else _backdrop_from_release(data)
    episodes_for_total = episodes_override
    if episodes_for_total is None:
        raw_eps = data.get("episodes") or []
        episodes_for_total = [
            _episode_out(ep) for ep in raw_eps if isinstance(ep, dict)
        ]
    return {
        "id": data.get("id"),
        "title": name.get("main"),
        "title_en": name.get("english"),
        "alias": data.get("alias"),
        "year": data.get("year"),
        "type": (
            (data.get("type") or {}).get("value")
            if isinstance(data.get("type"), dict)
            else data.get("type")
        ),
        "is_ongoing": data.get("is_ongoing"),
        "episodes_total": _episodes_total(data, episodes_for_total),
        "description": data.get("description"),
        "poster": _absolute_poster(raw_poster),
        "backdrop": resolved_backdrop,
        "publish_day": data.get("publish_day"),
        "fresh_at": data.get("fresh_at"),
        "updated_at": data.get("updated_at"),
        "average_duration_of_episode": data.get("average_duration_of_episode"),
        "genres": [
            g.get("name")
            for g in (data.get("genres") or [])
            if isinstance(g, dict) and g.get("name")
        ],
        "popularity": data.get("added_in_users_favorites"),
        "score": data.get("score") or data.get("rating"),
        "rating": data.get("score") or data.get("rating"),
    }


def _run_fallbacks(
    title: str,
    episode: int,
    title_en: Optional[str],
    shikimori_id: Optional[str] = None,
    kinopoisk_id: Optional[int] = None,
    allowed_providers: Optional[list[str]] = None,
    year: Optional[int] = None,
    kind: Optional[str] = None,
    kodik_id: Optional[str] = None,
) -> dict[str, Any]:
    return try_fallbacks(
        title,
        episode,
        title_en=title_en,
        shikimori_id=shikimori_id,
        kinopoisk_id=kinopoisk_id,
        allowed_providers=allowed_providers,
        year=year,
        kind=kind,
        kodik_id=kodik_id,
    )


@app.on_event("startup")
def _warm_catalog_cache() -> None:
    """Seed disk cache + background full crawl so /catalog stays responsive."""
    try:
        warm_unified_catalog(extractor, _release_card, force=False)
    except Exception:
        pass


@app.get("/health")
def health():
    flags = health_flags()
    return {
        "ok": True,
        "engine": "anicli-api",
        "source": "anilibria",
        **flags,
    }


@app.get("/search")
def search(q: str = Query(..., min_length=1)):
    try:
        results = extractor.search(q)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"results": [_release_card(item.data) for item in results]}


@app.get("/ongoing")
def ongoing():
    try:
        results = extractor.ongoing()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"results": [_release_card(item.data) for item in results]}


@app.get("/catalog")
def catalog(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=50),
    sorting: str = Query("RATING_DESC"),
):
    """Paginated AniLiberty catalog. Default sort is popularity (RATING_DESC)."""
    params: dict[str, Any] = {"page": page, "limit": limit}
    if sorting:
        params["f[sorting]"] = sorting
    try:
        resp = extractor.http.get(
            "https://aniliberty.top/api/v1/anime/catalog/releases",
            headers={"Accept": "application/json"},
            params=params,
        )
        resp.raise_for_status()
        body = resp.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, list):
        raise HTTPException(status_code=502, detail="Unexpected catalog payload")
    return {
        "results": [_release_card(item) for item in data if isinstance(item, dict)],
        "meta": body.get("meta") if isinstance(body, dict) else None,
    }


@app.get("/catalog/unified")
def catalog_unified(
    page: int = Query(1, ge=1),
    limit: int = Query(36, ge=1, le=48),
    refresh: bool = Query(False),
    q: Optional[str] = Query(None),
    genre: Optional[str] = Query(None, description="Comma-separated genres (OR match)"),
    sort: Optional[str] = Query(
        None,
        description="rating|year|episodes|title|popular",
    ),
    order: Optional[str] = Query(None, description="asc|desc"),
):
    """Deduped union catalog across AniLibria + Alloha + Kodik when reachable.

    Optional q=/genre=/sort=/order= filter & sort the cached browse list server-side.
    Full source crawl cached in-memory + disk (~45 min TTL, background refresh).
    """
    try:
        return get_unified_catalog(
            extractor,
            _release_card,
            page=page,
            limit=limit,
            force=refresh,
            q=q,
            genre=genre,
            sort=sort,
            order=order,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/catalog/genres")
def catalog_genres(refresh: bool = Query(False)):
    """Aggregate genre list with counts from the cached unified catalog."""
    try:
        payload = get_unified_catalog(
            extractor,
            _release_card,
            page=1,
            limit=1,
            force=refresh,
        )
        meta = payload.get("meta") or {}
        genres = meta.get("genres") or []
        return {"genres": genres, "total": len(genres)}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/search/unified")
def search_unified(
    q: str = Query(..., min_length=1),
    limit: int = Query(42, ge=1, le=48),
    genre: Optional[str] = Query(None),
    sort: Optional[str] = Query(None),
    order: Optional[str] = Query(None),
):
    """Cross-source search with the same dedupe rules as /catalog/unified."""
    try:
        return unified_search(
            extractor,
            _release_card,
            q,
            limit=limit,
            genre=genre,
            sort=sort,
            order=order,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/lookup/{provider}/{release_id}")
def lookup_provider(
    provider: str,
    release_id: str,
    title_hint: Optional[str] = None,
):
    """Resolve metadata for non-AniLibria catalog slugs (-av / -kd / -ah / -cl).

    Legacy -av AnimeVost slugs soft-resolve by title hint (no AnimeVost API).
    """
    prov = provider.strip().lower()
    cached = lookup_cached(prov, release_id)
    if cached:
        return dict(cached)

    if prov == "animevost":
        try:
            rid = int(release_id)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="invalid id") from exc
        card = lookup_animevost(rid, title_hint=title_hint)
        if not card:
            raise HTTPException(
                status_code=404,
                detail="AnimeVost removed — open by title from catalog or use another provider",
            )
        return dict(card)

    # Kodik/Alloha (and legacy Collaps slugs): rely on cache from unified browse/search; soft stub from hint
    if title_hint:
        return {
            "id": f"{prov[:2]}{release_id}" if prov != "kodik" else f"kd{release_id}",
            "primary_provider": prov,
            "providers": [prov],
            "title": title_hint.replace("-", " ").strip(),
            "title_en": title_hint.replace("-", " ").strip(),
            "provider_id": release_id,
            "source_ids": {prov: release_id},
            "shikimori_id": release_id if prov == "kodik" else None,
        }

    raise HTTPException(status_code=404, detail="not found")


@app.get("/release/{release_id}")
def release(release_id: int):
    from anicli_api.source.parsers.aniliberty_parser import AnilibertyApi

    result = AnilibertyApi.get_release(extractor.http, id=release_id)
    if not result.is_ok:
        raise HTTPException(status_code=404, detail="Release not found")
    value = result.value
    raw_episodes = value.get("episodes") or []
    episodes = [_episode_out(ep) for ep in raw_episodes if isinstance(ep, dict)]

    # Sparse fieldset sometimes omits nested episodes on the full payload — retry include.
    if not episodes:
        sparse = AnilibertyApi.get_release_episodes(extractor.http, id=release_id)
        if sparse.is_ok:
            sparse_eps = (sparse.value or {}).get("episodes") or []
            episodes = [_episode_out(ep) for ep in sparse_eps if isinstance(ep, dict)]

    return {
        "release": _release_card(value, episodes_override=episodes),
        "episodes": episodes,
    }


@app.get("/resolve")
def resolve(
    title: str = Query(..., min_length=1),
    episode: int = Query(1, ge=1),
    title_en: Optional[str] = None,
    shikimori_id: Optional[str] = None,
    kinopoisk_id: Optional[int] = None,
    anilibria_id: Optional[int] = Query(None, ge=1),
    kodik_id: Optional[str] = Query(
        None,
        description="Admin pin: Kodik id / serial id when fuzzy title search fails.",
    ),
    kind: Optional[str] = Query(
        None,
        description="Shikimori/media kind (tv, movie, ova, …) — rejects franchise film↔TV swaps.",
    ),
    year: Optional[int] = Query(
        None,
        ge=1900,
        le=2100,
        description="Title premiere year — disambiguates franchise remakes/rebuilds.",
    ),
    skip_anilibria: bool = Query(
        False,
        description="When SSR already loaded AniLibria by id — only collect secondary providers.",
    ),
    providers: Optional[str] = Query(
        None,
        description="Comma-separated list of providers to include (kodik, alloha, anilibria). "
        "When set, only these providers are collected. Omit to collect all configured providers.",
    ),
):
    """Find best AniLibria match and return HLS + secondary providers for episode.

    Always collects Alloha → Kodik in parallel (timeout-bounded)
    so the watch UI can offer «Плеер» even when AniLibria HLS works. AniLibria stays
    the default playback provider when present.

    Prefer `anilibria_id` (strict) over fuzzy title search. Never accept a weak
    first-hit from AniLibria search (e.g. «Адский рай» → Helluva Boss).
    When kind=tv (or episode>1 / year is the TV premiere), franchise movies,
    short OVA packs, and 1-ep catalogs must not replace series episode 1.
    """
    picked = None
    picked_data: Optional[dict[str, Any]] = None

    if not skip_anilibria and anilibria_id:
        try:
            from anicli_api.source.parsers.aniliberty_parser import AnilibertyApi

            # Ok() exposes `.value`, not `.data` (sscgen runtime).
            result = AnilibertyApi.get_release(extractor.http, id=int(anilibria_id))
            if result is not None and getattr(result, "is_ok", False):
                value = getattr(result, "value", None)
                picked_data = value if isinstance(value, dict) else None
        except Exception:
            picked_data = None

    if not skip_anilibria and not picked_data:
        queries = [title]
        if title_en and title_en.lower() != title.lower():
            queries.append(title_en)

        best_item = None
        best_sc = -1
        for query in queries:
            try:
                results = extractor.search(query) or []
            except Exception:
                continue
            item, sc = pick_anilibria_search_item(
                results,
                title,
                title_en,
                kind=kind,
                year=year,
                episode=episode,
            )
            if item is not None and sc > best_sc:
                best_sc = sc
                best_item = item
        if best_item is not None:
            picked = best_item
            data = getattr(best_item, "data", None)
            if isinstance(data, dict):
                picked_data = data

    def _anilibria_episode_payload() -> dict[str, Any]:
        # Strict id path: build HLS from Aniliberty episode rows (no search object).
        if picked_data and not picked:
            raw_eps = picked_data.get("episodes") or []
            if not raw_eps:
                try:
                    from anicli_api.source.parsers.aniliberty_parser import AnilibertyApi

                    rid = int(picked_data.get("id") or anilibria_id or 0)
                    sparse = AnilibertyApi.get_release_episodes(extractor.http, id=rid)
                    if sparse is not None and getattr(sparse, "is_ok", False):
                        sparse_val = getattr(sparse, "value", None)
                        if isinstance(sparse_val, dict):
                            raw_eps = sparse_val.get("episodes") or []
                        elif isinstance(sparse_val, list):
                            raw_eps = sparse_val
                        else:
                            raw_eps = []
                    else:
                        raw_eps = []
                except Exception:
                    raw_eps = []
            episodes_out = [
                _episode_out(ep) for ep in raw_eps if isinstance(ep, dict)
            ]
            ep_row = next(
                (
                    ep
                    for ep in episodes_out
                    if int(ep.get("ordinal") or 0) == int(episode)
                ),
                None,
            )
            if not ep_row:
                raw_hit = next(
                    (
                        ep
                        for ep in raw_eps
                        if isinstance(ep, dict)
                        and _normalize_ordinal(ep.get("ordinal")) is not None
                        and int(float(ep.get("ordinal"))) == int(episode)
                    ),
                    None,
                )
                if raw_hit:
                    ep_row = _episode_out(raw_hit)
            if not ep_row:
                return {
                    "sources": [],
                    "ep": None,
                    "episodes": episodes_out,
                    "error": "episode_not_found",
                }
            sources: list[dict[str, Any]] = []
            for quality, key in ((480, "hls_480"), (720, "hls_720"), (1080, "hls_1080")):
                url = ep_row.get(key)
                if not url:
                    continue
                sources.append(
                    {
                        "provider": "anilibria",
                        "label": f"AniLibria {quality}p",
                        "quality": quality,
                        "type": "hls",
                        "hlsUrl": url,
                        "voiceLabel": "AniLibria",
                        "translation": "AniLibria",
                        "opening": ep_row.get("opening"),
                        "ending": ep_row.get("ending"),
                    }
                )
            sources.sort(key=lambda s: int(s.get("quality") or 0), reverse=True)
            return {
                "sources": sources,
                "ep": ep_row,
                "episodes": episodes_out,
                "error": None if sources else "no_hls",
                "from_id": True,
            }

        if not picked:
            return {"sources": [], "ep": None, "episodes": [], "error": "no_match"}
        anime = picked.get_anime()
        episodes = anime.get_episodes()
        ep = next(
            (
                e
                for e in episodes
                if (_normalize_ordinal(e.ordinal) is not None)
                and int(float(e.ordinal)) == int(episode)
            ),
            None,
        )
        if not ep:
            return {
                "sources": [],
                "ep": None,
                "episodes": episodes,
                "error": "episode_not_found",
            }
        sources = []
        for src in ep.get_sources():
            for video in src.get_videos():
                sources.append(
                    {
                        "provider": "anilibria",
                        "label": f"AniLibria {video.quality}p",
                        "quality": video.quality,
                        "type": video.type,
                        "hlsUrl": video.url,
                        "voiceLabel": "AniLibria",
                        "translation": "AniLibria",
                        "opening": ep.data.get("opening"),
                        "ending": ep.data.get("ending"),
                    }
                )
        sources.sort(key=lambda s: int(s.get("quality") or 0), reverse=True)
        return {
            "sources": sources,
            "ep": ep,
            "episodes": episodes,
            "error": None if sources else "no_hls",
        }

    # AniLibria episode HLS + secondary providers in parallel.
    allowed_providers = (
        [p.strip().lower() for p in providers.split(",") if p.strip()]
        if providers
        else None
    )
    skip_al = skip_anilibria or (
        allowed_providers is not None and "anilibria" not in allowed_providers
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        al_fut = (
            pool.submit(lambda: {"sources": [], "ep": None, "episodes": [], "error": "skipped"})
            if skip_al
            else pool.submit(_anilibria_episode_payload)
        )
        fb_fut = pool.submit(
            _run_fallbacks,
            title,
            episode,
            title_en,
            shikimori_id,
            kinopoisk_id,
            allowed_providers,
            year,
            kind,
            (kodik_id or "").strip() or None,
        )
        al = al_fut.result()
        # Give Kodik/Alloha real headroom even when AniLibria HLS is ready.
        # Client resolve budget is ~15s; 2.5s previously starved Kodik on many titles.
        fb_wait = 9.0 if al.get("sources") else None
        if fb_wait is not None:
            try:
                fb = fb_fut.result(timeout=fb_wait)
            except FuturesTimeout:
                fb = {}
        else:
            fb = fb_fut.result()

    fb_sources = fb.get("sources") or []
    fb_providers = list(fb.get("providers") or [])
    sources = al.get("sources") or []
    ep = al.get("ep")
    episodes = al.get("episodes") or []
    from_id = bool(al.get("from_id"))

    if from_id:
        al_ordinals = [
            int(e["ordinal"])
            for e in episodes
            if isinstance(e, dict) and int(e.get("ordinal") or 0) > 0
        ]
    else:
        al_ordinals = [
            int(float(e.ordinal))
            for e in episodes
            if hasattr(e, "ordinal") and _normalize_ordinal(e.ordinal) is not None
        ]
    al_total = merge_episodes_total(
        (picked_data or {}).get("episodes_total"),
        (picked_data or {}).get("episodes_count"),
        max(al_ordinals) if al_ordinals else None,
        len(al_ordinals) if al_ordinals else None,
    )
    fb_total = merge_episodes_total(
        fb.get("episodes_total"),
        (fb.get("release") or {}).get("episodes_total") if isinstance(fb.get("release"), dict) else None,
    )
    episodes_total = merge_episodes_total(al_total, fb_total)
    # Honest selector ceiling: last episode some provider can actually play.
    # `episodes_total` above still carries AniLibria's planned count.
    provider_spans = playable_episode_spans(al_ordinals, fb.get("provider_spans"))
    episodes_playable = max(provider_spans.values()) if provider_spans else None

    def _with_episode_meta(payload: dict[str, Any]) -> dict[str, Any]:
        out = dict(payload)
        out["provider_spans"] = provider_spans
        out["episodes_playable"] = episodes_playable
        if episodes_total:
            out["episodes_total"] = episodes_total
            rel = out.get("release")
            if isinstance(rel, dict):
                rel = dict(rel)
                rel["episodes_total"] = merge_episodes_total(
                    rel.get("episodes_total"), episodes_total
                )
                out["release"] = rel
        if al_ordinals and "episodes_available" not in out:
            out["episodes_available"] = al_ordinals
        return out

    if not picked_data and not picked:
        if fb_sources or fb_total:
            return _with_episode_meta(fb if fb_sources or fb.get("release") else {
                "found": True,
                "provider": "none",
                "release": fb.get("release"),
                "episode": episode,
                "sources": [],
                "episodes_total": fb_total,
                "error": "episode_not_found",
            })
        return {"found": False, "sources": [], "release": None, "provider": "anilibria"}

    release_card = _release_card(picked_data or (picked.data if picked else {}))
    if episodes_total:
        release_card["episodes_total"] = merge_episodes_total(
            release_card.get("episodes_total"), episodes_total
        )

    ep_title = None
    if isinstance(ep, dict):
        ep_title = ep.get("title")
    elif ep is not None:
        ep_title = getattr(ep, "title", None)

    if not ep:
        payload = {
            "found": True,
            "provider": "anilibria",
            "release": release_card,
            "episode": episode,
            "sources": [],
            "error": "episode_not_found",
            "episodes_available": al_ordinals,
            "episodes_total": episodes_total,
        }
        if fb_sources or fb.get("release"):
            out = dict(fb)
            out["fallback_of"] = "anilibria"
            out["release"] = out.get("release") or payload["release"]
            out["episodes_available"] = al_ordinals or out.get("episodes_available") or []
            return _with_episode_meta(out)
        return _with_episode_meta(payload)

    if sources:
        merged = merge_provider_sources(sources, fb_sources)
        providers = ["anilibria", *[p for p in fb_providers if p != "anilibria"]]
        out = {
            "found": True,
            "provider": "anilibria",
            "providers": providers,
            "release": release_card,
            "episode": episode,
            "episode_title": ep_title,
            "sources": merged,
            "episodes_available": al_ordinals,
            "episodes_total": episodes_total,
        }
        if isinstance(fb.get("providers_status"), dict):
            out["providers_status"] = fb["providers_status"]
        return _with_episode_meta(out)

    if fb_sources or fb.get("release"):
        out = dict(fb)
        out["fallback_of"] = "anilibria"
        out["release"] = out.get("release") or release_card
        out["episode_title"] = ep_title
        out["episodes_available"] = al_ordinals or out.get("episodes_available") or []
        return _with_episode_meta(out)

    return _with_episode_meta(
        {
            "found": True,
            "provider": "anilibria",
            "release": release_card,
            "episode": episode,
            "episode_title": ep_title,
            "sources": [],
            "error": al.get("error") or "no_hls",
            "episodes_available": al_ordinals,
            "episodes_total": episodes_total,
        }
    )



if __name__ == "__main__":
    import uvicorn

    uvicorn.run("server:app", host="127.0.0.1", port=5055, reload=False)
