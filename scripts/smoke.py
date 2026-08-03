"""Practical smoke checks for local ChetMedia (Next :3000 + bridge :5055)."""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

UA = {"User-Agent": "ChetMedia-smoke/1.0"}


def hit(url: str, timeout: float = 60, *, follow: bool = True):
    t0 = time.perf_counter()
    req = urllib.request.Request(url, headers=UA)

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: N803
            return None

    opener = (
        urllib.request.build_opener()
        if follow
        else urllib.request.build_opener(NoRedirect)
    )
    try:
        with opener.open(req, timeout=timeout) as r:
            body = r.read()
            ms = (time.perf_counter() - t0) * 1000
            return body, r.status, ms, dict(r.headers)
    except urllib.error.HTTPError as e:
        body = e.read() if e.fp else b""
        ms = (time.perf_counter() - t0) * 1000
        return body, e.code, ms, dict(e.headers or {})


def main() -> int:
    failures = 0

    print("=== bridge ===")
    for path in ("/health", "/catalog/unified?page=1&limit=12"):
        url = f"http://127.0.0.1:5055{path}"
        try:
            body, status, ms, _ = hit(url, 120)
            print(f"{ms:7.0f}ms  {status}  {path}  len={len(body)}")
            if status != 200:
                failures += 1
            if path.startswith("/health"):
                data = json.loads(body)
                print("  ok=", data.get("ok"), "fallbacks=", data.get("fallbacks"))
        except Exception as e:
            print(f"FAIL {path}: {e}")
            failures += 1

    print("=== next pages ===")
    pages = [
        ("/", "/"),
        ("/catalog", "/catalog"),
        ("/top", "/top"),
        ("/search?q=наруто", "/search?q=" + urllib.parse.quote("наруто")),
        ("/schedule", "/schedule"),
    ]
    for label, path in pages:
        url = f"http://127.0.0.1:3000{path}"
        try:
            body, status, ms, _ = hit(url, 120)
            text = body.decode("utf-8", "replace")
            stuck = "Загрузка каталога" in text and label == "/"
            shiki404 = "Shikimori HTTP 404" in text
            print(
                f"{ms:7.0f}ms  {status}  {label}  len={len(body)}"
                f"{'  STUCK' if stuck else ''}{'  SHIKI404' if shiki404 else ''}"
            )
            if status != 200 or stuck or shiki404:
                failures += 1
        except Exception as e:
            print(f"FAIL {label}: {e}")
            failures += 1

    try:
        class NoRedir(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None

        t0 = time.perf_counter()
        req = urllib.request.Request(
            "http://127.0.0.1:3000/settings", headers=UA
        )
        try:
            with urllib.request.build_opener(NoRedir).open(req, timeout=30) as r:
                body = r.read().decode("utf-8", "replace")
                ms = (time.perf_counter() - t0) * 1000
                # Next may soft-navigate (200) instead of HTTP 307 in some modes.
                ok = ("/login" in body and "next=/settings" in body) or "Войти" in body
                print(f"{ms:7.0f}ms  {r.status}  /settings  soft_login={ok}")
                if not ok:
                    failures += 1
        except urllib.error.HTTPError as e:
            ms = (time.perf_counter() - t0) * 1000
            loc = e.headers.get("Location") or ""
            print(f"{ms:7.0f}ms  {e.code}  /settings  -> {loc}")
            if e.code not in (301, 302, 303, 307, 308) or "/login" not in loc:
                failures += 1
    except Exception as e:
        print(f"FAIL /settings: {e}")
        failures += 1

    print("=== home slug + watch ===")
    html = ""
    try:
        body, status, ms, _ = hit("http://127.0.0.1:3000/", 90)
        html = body.decode("utf-8", "replace")
        print(f"{ms:7.0f}ms  home warm len={len(body)}")
    except Exception as e:
        print(f"FAIL home: {e}")
        failures += 1

    m = re.search(r"/anime/([^\"\s]+-al\d+)", html)
    print("slug", m.group(1) if m else None)
    print("stuck", "Загрузка каталога" in html)
    print("shiki404", "Shikimori HTTP 404" in html)

    if m:
        slug = m.group(1)
        rid = re.search(r"-al(\d+)$", slug).group(1)
        enc = urllib.parse.quote(slug)
        try:
            anime, status, ms, _ = hit(f"http://127.0.0.1:3000/anime/{enc}", 90)
            anime_html = anime.decode("utf-8", "replace")
            print(
                f"{ms:7.0f}ms  anime_ok",
                "Смотреть" in anime_html,
                "len",
                len(anime),
            )
        except Exception as e:
            print(f"FAIL anime: {e}")
            failures += 1

        try:
            watch, status, ms, _ = hit(f"http://127.0.0.1:3000/watch/{enc}/1", 120)
            watch_html = watch.decode("utf-8", "replace")
            print(f"{ms:7.0f}ms  watch status={status}")
            print("watch_video", "<video" in watch_html)
            print("watch_nosource", "Нет источника" in watch_html)
            print(
                "watch_quality",
                "1080" in watch_html or "720" in watch_html or "480" in watch_html,
            )
            if status != 200 or "Нет источника" in watch_html:
                failures += 1
        except Exception as e:
            print(f"FAIL watch: {e}")
            failures += 1

        try:
            release = json.loads(
                hit(f"http://127.0.0.1:5055/release/{rid}", 60)[0].decode()
            )
            eps = release.get("episodes") or []
            print("release_eps", len(eps))
            if eps:
                print(
                    "ep1_hls",
                    bool(
                        eps[0].get("hls_720")
                        or eps[0].get("hls_480")
                        or eps[0].get("hls_1080")
                    ),
                )
        except Exception as e:
            print(f"FAIL release: {e}")
            failures += 1

    print("=== hls proxy sample ===")
    try:
        search = json.loads(
            hit(
                "http://127.0.0.1:5055/search/unified?q="
                + urllib.parse.quote("Frieren")
                + "&limit=3",
                60,
            )[0].decode()
        )
        pick = (search.get("results") or [None])[0]
        if not pick:
            cat = json.loads(
                hit("http://127.0.0.1:5055/catalog/unified?page=1&limit=1", 60)[0].decode()
            )
            pick = (cat.get("results") or [None])[0]
        title = (pick or {}).get("title") or ""
        print("hls_pick", title)
        resol = json.loads(
            hit(
                "http://127.0.0.1:5055/resolve?"
                + urllib.parse.urlencode({"title": title, "episode": 1}),
                90,
            )[0].decode()
        )
        srcs = resol.get("sources") or []
        print("resolve_sources", len(srcs), "provider", resol.get("provider"))
        if srcs:
            hls = srcs[0].get("hlsUrl") or ""
            proxy = (
                "http://127.0.0.1:3000/api/proxy/hls?url="
                + urllib.parse.quote(hls, safe="")
            )
            pl, status, ms, headers = hit(proxy, 60)
            print(
                f"{ms:7.0f}ms  playlist status={status} "
                f"cache={headers.get('Cache-Control') or headers.get('cache-control')}"
            )
            text = pl.decode("utf-8", "replace")
            segs = [
                ln.strip()
                for ln in text.splitlines()
                if ln.strip() and not ln.startswith("#")
            ]
            if segs:
                seg = segs[0]
                seg_url = (
                    "http://127.0.0.1:3000" + seg
                    if seg.startswith("/")
                    else "http://127.0.0.1:3000/api/proxy/hls?url="
                    + urllib.parse.quote(seg, safe="")
                )
                t0 = time.perf_counter()
                req = urllib.request.Request(seg_url, headers=UA)
                with urllib.request.urlopen(req, timeout=60) as r:
                    first = r.read(64 * 1024)
                    ttfb = (time.perf_counter() - t0) * 1000
                    rest = r.read()
                    total = (time.perf_counter() - t0) * 1000
                print(
                    f"segment ttfb64k={ttfb:.0f}ms full={total:.0f}ms "
                    f"bytes={len(first) + len(rest)} cache={r.headers.get('Cache-Control')}"
                )
            else:
                print("FAIL no segments in playlist")
                failures += 1
        else:
            print("FAIL resolve returned no sources")
            failures += 1
    except Exception as e:
        print(f"FAIL hls: {e}")
        failures += 1

    print("=== room create ===")
    try:
        req = urllib.request.Request(
            "http://127.0.0.1:3000/api/rooms",
            data=json.dumps(
                {
                    "slug": "test-al1",
                    "title": "Test",
                    "shikimoriId": 1,
                    "episode": 1,
                    "hostName": "QA",
                }
            ).encode(),
            headers={**UA, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=15) as r:
            room = json.loads(r.read().decode())
        print("room", room.get("code"), room.get("ok"))
        if not room.get("ok") and not room.get("code"):
            failures += 1
    except Exception as e:
        print(f"FAIL room: {e}")
        failures += 1

    for path in ("/forgot-password", "/catalog", "/schedule", "/top", "/legal/dmca"):
        try:
            _, status, ms, _ = hit(f"http://127.0.0.1:3000{path}", 30)
            print(f"{ms:7.0f}ms  {path} {status}")
            if status != 200:
                failures += 1
        except Exception as e:
            print(f"FAIL {path}: {e}")
            failures += 1

    print("=== done failures=", failures)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
