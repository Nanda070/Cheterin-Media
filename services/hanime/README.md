# ChetMedia 18+ bridge

Localhost-only Express service for the ChetMedia `/hentai` catalog.

**Primary playable source:** [HentaiMama](https://hentaimama.io/) (WordPress sitemap + `get_player_contents` → MP4). Probed from the AWS VPS: catalog HTML and `gdvid.info` MP4s return HTTP 200 without a Cloudflare challenge.

AniLibria «Хентай» stays first-class in the Next app (same HLS pipeline as anime, `adultContent` / `canViewAdult`). This bridge fills titles AniLibria does not carry.

hanime.tv guest handshake remains Cloudflare-blocked from datacenter IPs and is **not** used for playback.

## Run (local)

```bash
cd services/hanime
npm install
npm start
```

Binds **`127.0.0.1:5060`** (Next `:3000`, anicli `:5055`).

```
HANIME_API_URL=http://127.0.0.1:5060
```

## ChetMedia-facing routes

| Method | Path | Notes |
|--------|------|--------|
| GET | `/health` | `{ ok, source, catalog, streams: ok\|blocked\|unknown }` |
| GET | `/trending/:time/:page` | Recent / deprioritized-3D catalog |
| GET | `/tags` | Genres from HentaiMama |
| GET | `/hentai-tags/:tag/:page` | Genre archive |
| GET | `/search?q=&page=` | Live `?s=` plus local filter |
| GET | `/watch/:slug` | Series or `…-episode-N`; `?meta=1` skips stream resolve |

Do **not** expose this port via nginx.

## Safety

Studio 18+ video only. Slugs/titles matching an underage blocklist are dropped. No image boards / UGC tubes.
