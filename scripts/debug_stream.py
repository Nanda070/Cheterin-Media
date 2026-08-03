import json
import urllib.request

# check posters from ongoing
data = json.load(urllib.request.urlopen("http://127.0.0.1:5055/ongoing", timeout=30))
p = data["results"][0]["poster"]
print("poster", p)

# check hls without/with referer
rel = json.load(urllib.request.urlopen(
    "http://127.0.0.1:5055/resolve?title=Frieren&title_en=Sousou%20no%20Frieren&episode=1",
    timeout=30,
))
url = rel["sources"][0]["hlsUrl"]
print("hls", url[:80])

def try_get(u, headers=None):
    req = urllib.request.Request(u, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read(200)
            return r.status, len(body), body[:40]
    except Exception as e:
        return "ERR", str(e)[:120], b""

print("no_ref", try_get(url))
print("with_ref", try_get(url, {"Referer": "https://anilibria.top/", "User-Agent": "Mozilla/5.0"}))
print("with_ref_tv", try_get(url, {"Referer": "https://anilibria.tv/", "User-Agent": "Mozilla/5.0"}))
