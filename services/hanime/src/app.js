/**
 * ChetMedia localhost 18+ bridge (127.0.0.1:5060).
 *
 * Primary playable catalog: HentaiMama (hentaimama.io) — sitemap + ajax MP4s.
 * hanime.tv guest handshake stays unused here: Cloudflare blocks it from AWS.
 *
 * AniLibria 18+ is first-class in the Next `/hentai` page (same HLS as anime).
 * This service fills titles that AniLibria does not have.
 *
 * Binds 127.0.0.1 only. Do not expose via nginx.
 */
const express = require("express");
const mama = require("./hentaimama");

const app = express();
app.use(express.json({ limit: "32kb" }));

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 5060);

let streamStatus = { at: 0, ok: null, error: null };
let streamStatusInflight = null;
const STREAM_STATUS_TTL_MS = 10 * 60 * 1000;

function streamsHealthField() {
  if (streamStatus.ok === true) return "ok";
  if (streamStatus.ok === false) return "blocked";
  return "unknown";
}

async function refreshStreamStatus() {
  const now = Date.now();
  if (streamStatus.ok != null && now - streamStatus.at < STREAM_STATUS_TTL_MS) {
    return streamStatus;
  }
  if (streamStatusInflight) return streamStatusInflight;
  streamStatusInflight = (async () => {
    try {
      const probe = await mama.probeStreams();
      streamStatus = {
        at: Date.now(),
        ok: Boolean(probe.ok),
        error: probe.ok ? null : probe.error || "no_sources",
      };
      return streamStatus;
    } catch (e) {
      streamStatus = {
        at: Date.now(),
        ok: false,
        error: (e && e.message) || "probe_failed",
      };
      return streamStatus;
    } finally {
      streamStatusInflight = null;
    }
  })();
  return streamStatusInflight;
}

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "hanime",
    source: mama.SOURCE,
    catalog: mama.catalogSize(),
    streams: streamsHealthField(),
    stream_error: streamStatus.error,
  });
  refreshStreamStatus().catch(() => {});
});

app.get("/trending/:time/:page", async (req, res, next) => {
  try {
    const results = await mama.trending(req.params.page);
    res.json({
      results,
      next_page: `/trending/${req.params.time}/${Number(req.params.page) + 1}`,
    });
  } catch (e) {
    next(e);
  }
});

app.get("/tags", async (_req, res, next) => {
  try {
    const results = await mama.listTags();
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
    const results = await mama.search(q, page);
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
    const metaOnly = String(req.query.meta || "") === "1";
    const video = await mama.getWatch(slug, { metaOnly });
    if (!video) {
      res.status(404).json({ error: "not_found", results: [] });
      return;
    }
    res.json({ results: [video] });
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
    const tag =
      type === "hentai-tags" || type === "tags"
        ? decodeURIComponent(category)
        : "";
    const results = tag ? await mama.byTag(tag, page) : [];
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
    source: mama.SOURCE,
    note: "HentaiMama catalog + MP4 streams. hanime.tv handshake is CF-blocked from datacenter IPs.",
  });
});

app.use((err, _req, res, _next) => {
  console.error("[hanime]", err.message || err);
  res.status(502).json({ error: err.message || "upstream_failed" });
});

app.listen(PORT, HOST, () => {
  console.log(`ChetMedia hanime bridge on http://${HOST}:${PORT} (${mama.SOURCE})`);
  mama
    .loadCatalog()
    .then(() => refreshStreamStatus())
    .catch((e) =>
      console.warn("[hanime] initial catalog load failed:", e.message),
    );
});
