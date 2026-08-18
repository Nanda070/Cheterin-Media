/**
 * ChetMedia localhost hanime bridge.
 *
 * Upstream Lishan778/hanime-api targeted hanime.tv `/api/v8/*` (dead — SPA 404).
 * Current site uses:
 *   - GET  https://guest.freeanimehentai.net/api/v11/search_hvs  (catalog)
 *   - POST https://guest.freeanimehentai.net/api/v11/handshake   (streams; CF may block)
 *
 * Binds 127.0.0.1 only. Do not expose via nginx.
 */
const crypto = require("crypto");
const https = require("https");
const http = require("http");
const express = require("express");

const app = express();
app.use(express.json({ limit: "32kb" }));

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 5060);
const GUEST_API =
  process.env.HANIME_GUEST_API || "https://guest.freeanimehentai.net";
const CSRF_URL =
  process.env.HANIME_CSRF_URL || "https://ct.hanime.tv/csrf-token";
const SEARCH_URL = `${GUEST_API}/api/v11/search_hvs`;
const HANDSHAKE_URL = `${GUEST_API}/api/v11/handshake`;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

/** In-memory catalog cache from search_hvs. */
let catalogCache = { at: 0, items: [] };
const CATALOG_TTL_MS = 10 * 60 * 1000;

/** Cached handshake probe — Cloudflare often 403s datacenter IPs. */
let streamStatus = { at: 0, ok: null, error: null };
let streamStatusInflight = null;
const STREAM_STATUS_TTL_MS = 10 * 60 * 1000;

function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const headers = {
      "User-Agent": UA,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      Origin: "https://hanime.tv",
      Referer: "https://hanime.tv/",
      ...(opts.headers || {}),
    };
    const body = opts.body != null ? JSON.stringify(opts.body) : null;
    if (body) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(body);
    }
    const req = lib.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: opts.method || "GET",
        headers,
        timeout: opts.timeout || 25000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
    if (body) req.write(body);
    req.end();
  });
}

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(s) {
  const t = String(s || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  return Buffer.from(t + "=".repeat((4 - (t.length % 4)) % 4), "base64");
}

/** Same AES-GCM package as hanime HTVPlayer (app_init). */
async function encryptHandshakePayload(payload) {
  const keyMaterial = crypto
    .createHash("sha256")
    .update("htv-insecure-handshake-v1")
    .digest();
  const iv = crypto.randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const cipher = crypto.createCipheriv("aes-256-gcm", keyMaterial, iv);
  cipher.setAAD(Buffer.from("htv-insecure-v1", "utf8"));
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const pack = {
    v: 1,
    alg: "AES-256-GCM",
    iv: b64url(iv),
    tag: b64url(tag),
    data: b64url(enc),
  };
  return b64url(Buffer.from(JSON.stringify(pack), "utf8"));
}

async function decryptXToken(token) {
  const pack = JSON.parse(fromB64url(token).toString("utf8"));
  const keyMaterial = crypto
    .createHash("sha256")
    .update("htv-insecure-handshake-v1")
    .digest();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    keyMaterial,
    fromB64url(pack.iv),
  );
  decipher.setAAD(Buffer.from("htv-insecure-v1", "utf8"));
  decipher.setAuthTag(fromB64url(pack.tag));
  return Buffer.concat([
    decipher.update(fromB64url(pack.data)),
    decipher.final(),
  ]).toString("utf8");
}

function mapCard(x) {
  return {
    id: x.id,
    name: x.name,
    slug: x.slug,
    cover_url: x.cover_url || x.poster_url || null,
    views: x.views ?? null,
    link: `/watch/${x.slug}`,
  };
}

async function loadCatalog(force = false) {
  const now = Date.now();
  if (!force && catalogCache.items.length && now - catalogCache.at < CATALOG_TTL_MS) {
    return catalogCache.items;
  }
  const res = await request(SEARCH_URL);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`search_hvs HTTP ${res.status}`);
  }
  let items;
  try {
    items = JSON.parse(res.body);
  } catch {
    throw new Error("search_hvs invalid JSON");
  }
  if (!Array.isArray(items)) throw new Error("search_hvs unexpected shape");
  catalogCache = { at: now, items };
  return items;
}

function filterCatalog(items, { q, tag } = {}) {
  let out = items;
  if (tag) {
    const key = tag.toLowerCase();
    out = out.filter(
      (x) => Array.isArray(x.tags) && x.tags.some((t) => String(t).toLowerCase() === key),
    );
  }
  if (q) {
    const needle = q.toLowerCase();
    out = out.filter((x) => {
      const hay = `${x.name || ""} ${x.search_titles || ""} ${x.slug || ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }
  return out;
}

function sortCatalog(items, mode = "views") {
  const copy = [...items];
  if (mode === "recent") {
    copy.sort(
      (a, b) =>
        (b.released_at_unix || b.created_at_unix || 0) -
        (a.released_at_unix || a.created_at_unix || 0),
    );
  } else {
    copy.sort((a, b) => (b.views || 0) - (a.views || 0));
  }
  return copy;
}

function pageSlice(items, page, pageSize = 36) {
  const p = Math.max(0, Number(page) || 0);
  const start = p * pageSize;
  return items.slice(start, start + pageSize);
}

async function fetchCsrf() {
  const res = await request(CSRF_URL);
  if (res.status < 200 || res.status >= 300) return null;
  try {
    const j = JSON.parse(res.body);
    return j.csrf_token || null;
  } catch {
    return null;
  }
}

function parseSetCookie(headers) {
  const raw = headers["set-cookie"];
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw]).map((c) => c.split(";")[0]);
}

/**
 * Attempt player handshake → decrypt x-token → sources[].
 * Cloudflare often blocks POST from datacenter IPs; returns [] then.
 */
async function fetchStreams(slug) {
  const csrf = await fetchCsrf();
  const cookies = [];
  if (csrf) {
    // csrf endpoint may set htv_csrf_proof — fetch again to collect cookie
    const csrfRes = await request(CSRF_URL);
    cookies.push(...parseSetCookie(csrfRes.headers));
  }

  const payload = {
    timestamp_unix: Math.floor(Date.now() / 1000),
    directive: "htv_player_handshake",
    slug,
  };
  const token = await encryptHandshakePayload(payload);
  const body = { token };
  if (csrf) body.csrf_token = csrf;

  const res = await request(HANDSHAKE_URL, {
    method: "POST",
    body,
    headers: {
      Cookie: cookies.join("; "),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
      "x-signature-version": "web2",
    },
  });

  const xtoken = res.headers["x-token"];
  if (!xtoken || res.status < 200 || res.status >= 300) {
    return {
      streams: [],
      error:
        res.status === 403
          ? "handshake_blocked"
          : `handshake_http_${res.status}`,
    };
  }

  let plain;
  try {
    plain = await decryptXToken(xtoken);
  } catch {
    return { streams: [], error: "token_decrypt_failed" };
  }

  let data;
  try {
    data = JSON.parse(plain);
  } catch {
    return { streams: [], error: "token_json_failed" };
  }

  const sources = Array.isArray(data?.sources) ? data.sources : [];
  const streams = sources
    .map((s) => ({
      width: Number(s.width) || 0,
      height: Number(s.height) || 0,
      size_mbs: s.size_mbs ?? s.filesize_mbs ?? null,
      url: s.url || s.src || s.file || "",
    }))
    .filter((s) => Boolean(s.url));

  return { streams, error: streams.length ? null : "no_sources" };
}

function streamsHealthField() {
  if (streamStatus.ok === true) return "ok";
  if (streamStatus.ok === false) return "blocked";
  return "unknown";
}

async function refreshStreamStatus(catalog) {
  const now = Date.now();
  if (
    streamStatus.ok != null &&
    now - streamStatus.at < STREAM_STATUS_TTL_MS
  ) {
    return streamStatus;
  }
  if (streamStatusInflight) return streamStatusInflight;
  streamStatusInflight = (async () => {
    try {
      const sample = catalog.find((x) => x && x.slug);
      if (!sample) {
        streamStatus = { at: Date.now(), ok: null, error: "no_catalog" };
        return streamStatus;
      }
      const { streams, error } = await fetchStreams(sample.slug);
      streamStatus = {
        at: Date.now(),
        ok: streams.length > 0,
        error: streams.length ? null : error,
      };
      return streamStatus;
    } catch (e) {
      streamStatus = {
        at: Date.now(),
        ok: false,
        error: (e && e.message) || "handshake_failed",
      };
      return streamStatus;
    } finally {
      streamStatusInflight = null;
    }
  })();
  return streamStatusInflight;
}

function franchiseFromCatalog(item, catalog) {
  if (!item) return [];
  // Same brand + shared title prefix heuristic (hanime no longer returns franchise list in search)
  const brand = item.brand;
  const base = String(item.name || "")
    .replace(/\s+\d+$/i, "")
    .replace(/\s+season\s+\d+$/i, "")
    .trim()
    .toLowerCase();
  if (!base || base.length < 4) return [mapCard(item)];
  const related = catalog.filter((x) => {
    if (x.slug === item.slug) return true;
    if (brand && x.brand !== brand) return false;
    const n = String(x.name || "").toLowerCase();
    return n.includes(base) || base.includes(n.replace(/\s+\d+$/i, "").trim());
  });
  return sortCatalog(related, "recent").map(mapCard).slice(0, 24);
}

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "hanime",
    catalog: catalogCache.items.length,
    streams: streamsHealthField(),
    stream_error: streamStatus.error,
  });
  if (catalogCache.items.length) {
    refreshStreamStatus(catalogCache.items).catch(() => {});
  }
});

app.get("/trending/:time/:page", async (req, res, next) => {
  try {
    const catalog = await loadCatalog();
    // time window ignored for local sort — views proxy for “trending”
    const sorted = sortCatalog(catalog, "views");
    const page = req.params.page;
    const results = pageSlice(sorted, page).map(mapCard);
    res.json({
      results,
      next_page: `/trending/${req.params.time}/${Number(page) + 1}`,
    });
  } catch (e) {
    next(e);
  }
});

app.get("/tags", async (_req, res, next) => {
  try {
    const catalog = await loadCatalog();
    const counts = new Map();
    for (const item of catalog) {
      for (const t of item.tags || []) {
        const text = String(t).trim();
        if (!text) continue;
        counts.set(text, (counts.get(text) || 0) + 1);
      }
    }
    const results = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 200)
      .map(([text], i) => ({
        id: i + 1,
        text,
        url: `/hentai-tags/${encodeURIComponent(text)}/0`,
      }));
    res.json({ results });
  } catch (e) {
    next(e);
  }
});

app.get("/search", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    const page = Math.max(0, Number(req.query.page) || 0);
    if (!q) {
      res.json({ results: [], next_page: null });
      return;
    }
    const catalog = await loadCatalog();
    const filtered = sortCatalog(filterCatalog(catalog, { q }), "views");
    const results = pageSlice(filtered, page).map(mapCard);
    res.json({
      results,
      next_page: results.length
        ? `/search?q=${encodeURIComponent(q)}&page=${page + 1}`
        : null,
    });
  } catch (e) {
    next(e);
  }
});

app.get("/watch/:slug", async (req, res, next) => {
  try {
    const slug = req.params.slug;
    const catalog = await loadCatalog();
    const item = catalog.find((x) => x.slug === slug);
    if (!item) {
      res.status(404).json({ error: "not_found", results: [] });
      return;
    }
    const metaOnly = String(req.query.meta || "") === "1";
    const { streams, error } = metaOnly
      ? { streams: [], error: null }
      : await fetchStreams(slug);
    const tags = (item.tags || []).map((t) => ({
      name: t,
      link: `/hentai-tags/${encodeURIComponent(t)}/0`,
    }));
    res.json({
      results: [
        {
          id: item.id,
          name: item.name,
          slug: item.slug,
          description: item.description,
          poster_url: item.poster_url,
          cover_url: item.cover_url,
          views: item.views,
          streams,
          stream_error: error,
          tags,
          episodes: franchiseFromCatalog(item, catalog),
        },
      ],
    });
  } catch (e) {
    next(e);
  }
});

app.get("/:type/:category/:page", async (req, res, next) => {
  try {
    const { type, category, page } = req.params;
    if (["watch", "trending", "search", "tags", "health"].includes(type)) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    const catalog = await loadCatalog();
    const tag =
      type === "hentai-tags" || type === "tags" ? decodeURIComponent(category) : "";
    const filtered = sortCatalog(filterCatalog(catalog, { tag }), "views");
    const results = pageSlice(filtered, page).map(mapCard);
    res.json({
      results,
      next_page: `/${type}/${category}/${Number(page) + 1}`,
    });
  } catch (e) {
    next(e);
  }
});

app.get("/", (_req, res) => {
  res.json({
    ok: true,
    service: "chetmedia-hanime",
    note: "Modern hanime.tv guest API (v11 search_hvs). Legacy v8 API is gone.",
  });
});

app.use((err, _req, res, _next) => {
  console.error("[hanime]", err.message || err);
  res.status(502).json({ error: err.message || "upstream_failed" });
});

app.listen(PORT, HOST, () => {
  console.log(`ChetMedia hanime bridge on http://${HOST}:${PORT}`);
  loadCatalog()
    .then((items) => refreshStreamStatus(items))
    .catch((e) =>
      console.warn("[hanime] initial catalog load failed:", e.message),
    );
});
