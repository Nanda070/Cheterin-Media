# ChetMedia hanime bridge

Localhost-only Express service for the ChetMedia `/hentai` catalog.

Based on ideas from [Lishan778/hanime-api](https://github.com/Lishan778/hanime-api), but **not** a verbatim copy: hanime.tv retired `/api/v8/*` (SPA 404). This bridge uses the current guest API:

| Use | Upstream |
|-----|----------|
| Catalog / search / tags | `GET https://guest.freeanimehentai.net/api/v11/search_hvs` |
| Streams | `POST …/api/v11/handshake` (AES token; **Cloudflare may block** datacenter IPs) |

**Not** the AniLibria «Хентай» genre — same 18+ flag (`adultContent` / `canViewAdult`), separate UI at `/hentai`.

## Run (local)

```bash
cd services/hanime
npm install
npm start
```

Binds **`127.0.0.1:5060`** (Next `:3000`, anicli `:5055`).

```bash
HOST=127.0.0.1 PORT=5060 npm start
```

Web app:

```
HANIME_API_URL=http://127.0.0.1:5060
```

## ChetMedia-facing routes

| Method | Path | Notes |
|--------|------|--------|
| GET | `/health` | `{ ok: true }` |
| GET | `/trending/:time/:page` | Sorted by views (cached catalog) |
| GET | `/tags` | Derived from catalog tags |
| GET | `/hentai-tags/:tag/:page` | Filter by tag |
| GET | `/search?q=&page=` | Local filter on catalog |
| GET | `/watch/:slug` | Metadata + streams (streams may be empty if handshake blocked) |

Do **not** expose this port via nginx.

## Streams note

Handshake crypto matches the site’s HTVPlayer (`htv-insecure-handshake-v1`). If the host IP is challenged by Cloudflare, `/watch/:slug` still returns title metadata with `streams: []` and `stream_error`. The watch UI then offers an external link to hanime.tv for users who already passed ChetMedia’s 18+ gate.
