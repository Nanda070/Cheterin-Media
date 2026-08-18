/**
 * HentaiMama (hentaimama.io) catalog + MP4 streams.
 *
 * Datacenter-friendly: homepage/search/sitemap and wp-admin ajax return 200
 * from AWS without a Cloudflare challenge. Not a CF bypass — just HTTP GET/POST.
 *
 * Studio 18+ video only. Titles matching the underage blocklist are dropped.
 */
const https = require("https");
const http = require("http");

const SITE = "https://hentaimama.io";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const CATALOG_TTL_MS = 20 * 60 * 1000;
const SERIES_TTL_MS = 8 * 60 * 1000;
const PAGE_SIZE = 36;
const MAX_ARCHIVE_PAGES = 60;

/** Drop anything that looks like CSAM / underage — never list or resolve. */
const BLOCKED_RE =
  /\b(loli|lolicon|shota|shotacon|toddler|underage|kodomo|child\b|children|cub\b|little[-_ ]?(girl|boy)|shoujo[-_ ]loli)\b/i;

const catalogState = { at: 0, items: [], tags: [], inflight: null };
const seriesCache = new Map();

function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === "https:" ? https : http;
    const headers = {
      "User-Agent": UA,
      Accept: opts.accept || "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: opts.referer || `${SITE}/`,
      Origin: SITE,
      ...(opts.headers || {}),
    };
    const body = opts.body != null ? opts.body : null;
    if (body) {
      headers["Content-Type"] =
        opts.contentType || "application/x-www-form-urlencoded; charset=UTF-8";
      headers["Content-Length"] = Buffer.byteLength(body);
    }
    const req = lib.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: opts.method || "GET",
        headers,
        timeout: opts.timeout || 20000,
      },
      (res) => {
        const chunks = [];
        let size = 0;
        const max = opts.maxBytes || 700000;
        res.on("data", (c) => {
          size += c.length;
          if (size <= max) chunks.push(c);
        });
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

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ")
    .trim();
}

function titleFromSlug(slug) {
  return String(slug || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function isBlockedText(...parts) {
  return BLOCKED_RE.test(parts.filter(Boolean).join(" "));
}

function isEpisodeSlug(slug) {
  return /(?:^|-)episode-\d+$/i.test(slug || "");
}

function seriesSlugFromEpisode(slug) {
  return String(slug || "").replace(/-episode-\d+$/i, "");
}

function episodeOrdinal(slug) {
  const m = String(slug || "").match(/episode-(\d+)$/i);
  return m ? Number(m[1]) : 1;
}

function absoluteUrl(href) {
  if (!href) return null;
  if (href.startsWith("http://") || href.startsWith("https://")) return href;
  if (href.startsWith("//")) return `https:${href}`;
  if (href.startsWith("/")) return `${SITE}${href}`;
  return `${SITE}/${href}`;
}

function isPlaceholderImageUrl(url) {
  if (!url) return true;
  const s = String(url).trim();
  return !s || /^data:/i.test(s) || /^blob:/i.test(s);
}

/** Prefer lazyload data-src over placeholder src (1×1 GIF). */
function pickImageUrlFromTag(tagHtml) {
  if (!tagHtml) return null;
  const attrs = [
    ...tagHtml.matchAll(
      /(?:data-src|data-lazy-src|data-original|srcset|src)\s*=\s*"([^"]+)"/gi,
    ),
  ].map((m) => m[1].trim());
  for (const raw of attrs) {
    if (isPlaceholderImageUrl(raw)) continue;
    const first = raw.split(/\s+/)[0];
    if (isPlaceholderImageUrl(first)) continue;
    if (
      /\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)/i.test(first) ||
      /wp-content\/uploads/i.test(first)
    ) {
      return absoluteUrl(first);
    }
  }
  return null;
}

function pickImageFromHtml(html) {
  const imgTag = html.match(/<(?:img|amp-img)\b[^>]*>/i);
  return imgTag ? pickImageUrlFromTag(imgTag[0]) : null;
}

function mapCard(item) {
  return {
    id: item.id || item.slug,
    name: item.name,
    slug: item.slug,
    cover_url: item.cover_url || null,
    views: item.views ?? null,
    link: `/watch/${item.slug}`,
  };
}

function sortForBrowse(items) {
  const copy = [...items];
  copy.sort((a, b) => {
    const a3 = a.slug.startsWith("3d-") ? 1 : 0;
    const b3 = b.slug.startsWith("3d-") ? 1 : 0;
    if (a3 !== b3) return a3 - b3;
    const ar = a.recentRank ?? 9999;
    const br = b.recentRank ?? 9999;
    if (ar !== br) return ar - br;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
  return copy;
}

function pageSlice(items, page, pageSize = PAGE_SIZE) {
  const p = Math.max(0, Number(page) || 0);
  const start = p * pageSize;
  return items.slice(start, start + pageSize);
}

function parseTvshowSlugs(html) {
  const slugs = [];
  const seen = new Set();
  const re = /https?:\/\/hentaimama\.io\/tvshows\/([a-z0-9][a-z0-9-]*)\//gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1].toLowerCase();
    if (slug === "page" || seen.has(slug)) continue;
    seen.add(slug);
    slugs.push(slug);
  }
  return slugs;
}

function parseCardsFromHtml(html) {
  const bySlug = new Map();
  const articleRe = /<article\b[\s\S]*?<\/article>/gi;
  let article;
  while ((article = articleRe.exec(html))) {
    const block = article[0];
    const slugM = block.match(/\/tvshows\/([a-z0-9][a-z0-9-]*)\//i);
    if (!slugM) continue;
    const slug = slugM[1].toLowerCase();
    if (slug === "page") continue;
    const nameM =
      block.match(/<h3[^>]*>\s*<a[^>]*>([^<]+)<\/a>/i) ||
      block.match(/<a[^>]+href="[^"]*\/tvshows\/[^"]+"[^>]*>([^<]+)<\/a>/i);
    const imgUrl = pickImageFromHtml(block);
    const name = decodeEntities(nameM ? nameM[1] : titleFromSlug(slug));
    if (isBlockedText(slug, name)) continue;
    bySlug.set(slug, {
      id: slug,
      slug,
      name,
      cover_url: imgUrl,
      views: null,
      recentRank: 9999,
    });
  }
  if (!bySlug.size) {
    for (const slug of parseTvshowSlugs(html)) {
      if (isBlockedText(slug)) continue;
      bySlug.set(slug, {
        id: slug,
        slug,
        name: titleFromSlug(slug),
        cover_url: null,
        views: null,
        recentRank: 9999,
      });
    }
  }
  return [...bySlug.values()];
}

function parseEpisodeSlugs(html, seriesSlug) {
  const out = [];
  const seen = new Set();
  const re = /https?:\/\/hentaimama\.io\/episodes\/([a-z0-9][a-z0-9-]*)\//gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1].toLowerCase();
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  out.sort((a, b) => episodeOrdinal(a) - episodeOrdinal(b));
  if (!seriesSlug) return out;
  const filtered = out.filter(
    (slug) => slug.startsWith(seriesSlug) || slug.includes(seriesSlug),
  );
  return filtered.length ? filtered : out;
}

function parseGenres(html) {
  const tags = [];
  const seen = new Set();
  const re = /\/genre\/([a-z0-9][a-z0-9-]*)\//gi;
  let m;
  while ((m = re.exec(html))) {
    const slug = m[1].toLowerCase();
    if (seen.has(slug) || slug === "page") continue;
    if (isBlockedText(slug)) continue;
    seen.add(slug);
    tags.push(titleFromSlug(slug));
  }
  return tags;
}

function parsePoster(html) {
  const sheader = html.match(
    /<div class="sheader">[\s\S]*?<div class="data">/i,
  );
  if (sheader) {
    const posterDiv = sheader[0].match(/<div class="poster">[\s\S]*?<\/div>/i);
    if (posterDiv) {
      const picked = pickImageFromHtml(posterDiv[0]);
      if (picked) return picked;
    }
  }
  const imgs =
    html.match(/wp-content\/uploads\/[^"' \s>]+\.(?:jpg|jpeg|png|webp)/gi) ||
    [];
  const posterPick = imgs.find(
    (p) => !/snapshot|mkv_|\/themes\//i.test(p) && /poster/i.test(p),
  );
  if (posterPick) return absoluteUrl(posterPick);
  const fallback = imgs.find((p) => !/snapshot|mkv_|\/themes\//i.test(p));
  return fallback ? absoluteUrl(fallback) : null;
}

function parseEpisodePosterMap(html) {
  const map = {};
  const articleRe =
    /<article\b[^>]*class="[^"]*\bepisodes\b[^"]*"[\s\S]*?<\/article>/gi;
  let article;
  while ((article = articleRe.exec(html))) {
    const block = article[0];
    const slugM = block.match(/\/episodes\/([a-z0-9][a-z0-9-]*)\//i);
    if (!slugM) continue;
    const slug = slugM[1].toLowerCase();
    const posterDiv = block.match(/<div class="poster">[\s\S]*?<\/div>/i);
    const img = posterDiv
      ? pickImageFromHtml(posterDiv[0])
      : pickImageFromHtml(block);
    if (img) map[slug] = img;
  }
  const liRe = /<li[^>]*class="[^"]*mark-[^"]*"[\s\S]*?<\/li>/gi;
  let li;
  while ((li = liRe.exec(html))) {
    const block = li[0];
    const slugM = block.match(/\/episodes\/([a-z0-9][a-z0-9-]*)\//i);
    if (!slugM) continue;
    const slug = slugM[1].toLowerCase();
    const img = pickImageFromHtml(block);
    if (img) map[slug] = img;
  }
  return map;
}

function parseDescription(html) {
  const m =
    html.match(/property="og:description"\s+content="([^"]+)"/i) ||
    html.match(/itemprop="description"[^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<div[^>]+class="[^"]*wp-content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (!m) return "";
  return decodeEntities(m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).slice(0, 2000);
}

function parseTitle(html, fallback) {
  const m =
    html.match(/property="og:title"\s+content="([^"]+)"/i) ||
    html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  const t = m ? decodeEntities(m[1]) : fallback;
  return t && t.toLowerCase() !== "hentaimama" ? t : fallback;
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return out;
}

async function loadSitemapItems() {
  const res = await request(`${SITE}/tvshows-sitemap.xml`, {
    accept: "application/xml,text/xml,*/*",
  });
  if (res.status < 200 || res.status >= 300) return [];
  const slugs = parseTvshowSlugs(res.body);
  return slugs
    .filter((slug) => !isBlockedText(slug))
    .map((slug) => ({
      id: slug,
      slug,
      name: titleFromSlug(slug),
      cover_url: null,
      views: null,
      recentRank: 9999,
    }));
}

async function enrichFromArchive(itemsBySlug) {
  const home = await request(`${SITE}/`);
  if (home.status >= 200 && home.status < 300) {
    const epRe = /https?:\/\/hentaimama\.io\/episodes\/([a-z0-9][a-z0-9-]*)\//gi;
    let rank = 0;
    let m;
    while ((m = epRe.exec(home.body))) {
      const series = seriesSlugFromEpisode(m[1].toLowerCase());
      const item = itemsBySlug.get(series);
      if (item && item.recentRank === 9999) {
        item.recentRank = rank++;
      }
    }
    for (const card of parseCardsFromHtml(home.body)) {
      const cur = itemsBySlug.get(card.slug);
      if (!cur) {
        if (!isBlockedText(card.slug, card.name)) itemsBySlug.set(card.slug, card);
        continue;
      }
      if (card.name && card.name !== titleFromSlug(card.slug)) cur.name = card.name;
      if (card.cover_url && !cur.cover_url) cur.cover_url = card.cover_url;
    }
  }

  let maxPage = 1;
  const first = await request(`${SITE}/tvshows/`);
  if (first.status >= 200 && first.status < 300) {
    const pages = [...first.body.matchAll(/\/tvshows\/page\/(\d+)\//g)].map((x) =>
      Number(x[1]),
    );
    maxPage = Math.min(MAX_ARCHIVE_PAGES, Math.max(1, ...pages, 1));
    for (const card of parseCardsFromHtml(first.body)) {
      const cur = itemsBySlug.get(card.slug) || card;
      if (card.name) cur.name = card.name;
      if (card.cover_url) cur.cover_url = card.cover_url;
      itemsBySlug.set(card.slug, cur);
    }
  }

  const pageNums = [];
  for (let p = 2; p <= maxPage; p++) pageNums.push(p);
  await mapPool(pageNums, 4, async (p) => {
    try {
      const res = await request(`${SITE}/tvshows/page/${p}/`);
      if (res.status < 200 || res.status >= 300) return;
      for (const card of parseCardsFromHtml(res.body)) {
        const cur = itemsBySlug.get(card.slug) || card;
        if (card.name) cur.name = card.name;
        if (card.cover_url) cur.cover_url = card.cover_url;
        itemsBySlug.set(card.slug, cur);
      }
    } catch {
      /* skip a flaky archive page */
    }
  });
}

async function loadCatalog(force = false) {
  const now = Date.now();
  if (!force && catalogState.items.length && now - catalogState.at < CATALOG_TTL_MS) {
    return catalogState.items;
  }
  if (catalogState.inflight) return catalogState.inflight;

  catalogState.inflight = (async () => {
    const sitemap = await loadSitemapItems();
    const bySlug = new Map(sitemap.map((x) => [x.slug, x]));
    catalogState.items = sortForBrowse(
      [...bySlug.values()].filter((x) => !isBlockedText(x.slug, x.name)),
    );
    catalogState.at = Date.now();
    enrichFromArchive(bySlug)
      .then(() => {
        catalogState.items = sortForBrowse(
          [...bySlug.values()].filter((x) => !isBlockedText(x.slug, x.name)),
        );
        catalogState.at = Date.now();
      })
      .catch((e) => {
        console.warn("[hentaimama] archive enrich failed:", e.message || e);
      });
    loadHomeTags().catch(() => {});
    return catalogState.items;
  })().finally(() => {
    catalogState.inflight = null;
  });

  return catalogState.inflight;
}

function filterCatalog(items, { q, tag } = {}) {
  let out = items;
  if (tag) {
    const key = tag.toLowerCase().replace(/\s+/g, "-");
    out = out.filter(
      (x) =>
        (x.tags || []).some((t) => String(t).toLowerCase().replace(/\s+/g, "-") === key) ||
        String(x.name || "").toLowerCase().includes(tag.toLowerCase()),
    );
  }
  if (q) {
    const needle = q.toLowerCase();
    out = out.filter((x) => {
      const hay = `${x.name || ""} ${x.slug || ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }
  return out;
}

async function searchLive(q) {
  const res = await request(`${SITE}/?s=${encodeURIComponent(q)}`);
  if (res.status < 200 || res.status >= 300) return [];
  return parseCardsFromHtml(res.body).filter((x) => !isBlockedText(x.slug, x.name));
}

async function fetchTagPage(tag, page = 0) {
  const slug = String(tag || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  if (!slug || isBlockedText(slug)) return [];
  const path =
    page > 0
      ? `${SITE}/genre/${encodeURIComponent(slug)}/page/${page + 1}/`
      : `${SITE}/genre/${encodeURIComponent(slug)}/`;
  const res = await request(path);
  if (res.status < 200 || res.status >= 300) return [];
  return parseCardsFromHtml(res.body).filter((x) => !isBlockedText(x.slug, x.name));
}

async function loadHomeTags() {
  try {
    const res = await request(`${SITE}/`);
    if (res.status < 200 || res.status >= 300) return [];
    const names = parseGenres(res.body);
    catalogState.tags = names.slice(0, 200).map((text, i) => ({
      id: i + 1,
      text,
      url: `/hentai-tags/${encodeURIComponent(text)}/0`,
    }));
    return catalogState.tags;
  } catch {
    return catalogState.tags;
  }
}

async function getSeries(slug) {
  const key = String(slug || "").toLowerCase();
  const hit = seriesCache.get(key);
  if (hit && Date.now() - hit.at < SERIES_TTL_MS) return hit.data;

  const url = `${SITE}/tvshows/${encodeURIComponent(key)}/`;
  const res = await request(url);
  if (res.status === 404) return null;
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`tvshow HTTP ${res.status}`);
  }
  const name = parseTitle(res.body, titleFromSlug(key));
  if (isBlockedText(key, name, res.body.slice(0, 4000))) return null;
  const episodeSlugs = parseEpisodeSlugs(res.body, key);
  const tags = parseGenres(res.body);
  const data = {
    id: key,
    slug: key,
    name,
    description: parseDescription(res.body),
    poster_url: parsePoster(res.body),
    cover_url: parsePoster(res.body),
    views: null,
    tags,
    episodeSlugs:
      episodeSlugs.length > 0 ? episodeSlugs : [`${key}-episode-1`],
    episodePosters: parseEpisodePosterMap(res.body),
  };
  seriesCache.set(key, { at: Date.now(), data });
  return data;
}

function pickPlayableUrls(html) {
  const urls = [];
  const seen = new Set();
  const re = /https?:\/\/[^"'\\\s>]+\.(?:mp4|m3u8)[^"'\\\s>]*/gi;
  let m;
  while ((m = re.exec(html))) {
    const url = m[0].replace(/\\+/g, "");
    if (seen.has(url)) continue;
    if (/juicyads|doubleclick|googlesyndication/i.test(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

function streamKind(url) {
  const path = url.split("?")[0].toLowerCase();
  if (path.endsWith(".m3u8")) return "hls";
  return "mp4";
}

function mirrorScore(u) {
  try {
    const h = new URL(u).hostname;
    if (h === "gdvid.info" || h.endsWith(".gdvid.info")) return 0;
    if (h.endsWith("hentaimama.io")) return 1;
    if (h.endsWith("javprovider.com")) return 2;
    return 5;
  } catch {
    return 9;
  }
}

function preferStable(urls) {
  return [...urls].sort((a, b) => mirrorScore(a) - mirrorScore(b));
}

function inferStreamHeight(url) {
  const u = String(url).toLowerCase();
  const m = u.match(/(?:^|[/_-])(1080|720|480|360|240)p?(?:[._/-]|$)/);
  if (m) return Number(m[1]);
  if (/1080/.test(u)) return 1080;
  if (/720/.test(u)) return 720;
  if (/480/.test(u)) return 480;
  if (/360/.test(u)) return 360;
  return 720;
}

function dedupeStreams(urls) {
  const byHeight = new Map();
  for (const url of urls) {
    const height = inferStreamHeight(url);
    const prev = byHeight.get(height);
    if (!prev || mirrorScore(url) < mirrorScore(prev.url)) {
      byHeight.set(height, { url, height, kind: streamKind(url) });
    }
  }
  return [...byHeight.values()]
    .sort((a, b) => b.height - a.height)
    .map(({ url, height, kind }) => ({
      width: Math.round((height * 16) / 9),
      height,
      size_mbs: null,
      url,
      kind,
    }));
}

async function extractEpisodeStreams(episodeSlug) {
  const epUrl = `${SITE}/episodes/${encodeURIComponent(episodeSlug)}/`;
  const page = await request(epUrl);
  if (page.status === 404) return { streams: [], error: "not_found" };
  if (page.status < 200 || page.status >= 300) {
    return { streams: [], error: `episode_http_${page.status}` };
  }
  if (isBlockedText(episodeSlug, page.body.slice(0, 3000))) {
    return { streams: [], error: "blocked" };
  }
  const idM =
    page.body.match(/a:'(\d+)'/) || page.body.match(/postid-(\d+)/i);
  if (!idM) return { streams: [], error: "no_post_id" };

  const body = `action=get_player_contents&a=${encodeURIComponent(idM[1])}`;
  const ajax = await request(`${SITE}/wp-admin/admin-ajax.php`, {
    method: "POST",
    body,
    referer: epUrl,
    headers: { "X-Requested-With": "XMLHttpRequest" },
  });
  if (ajax.status < 200 || ajax.status >= 300) {
    return { streams: [], error: `ajax_http_${ajax.status}` };
  }
  const decoded = ajax.body.replace(/\\+/g, "");
  const iframes = [
    ...decoded.matchAll(/src="(https?:\/\/[^"]+)"/gi),
  ].map((x) => x[1]);
  const mamaIframes = iframes.filter((u) =>
    /hentaimama\.io\/new[a-z0-9]*\.php\?p=/i.test(u),
  );
  const targets = mamaIframes.length ? mamaIframes : iframes.slice(0, 2);

  const found = [];
  for (const mirror of targets) {
    if (/gounlimited|mp4upload|streamtape|dood/i.test(mirror)) continue;
    try {
      const mir = await request(mirror, { referer: epUrl, timeout: 15000 });
      if (mir.status < 200 || mir.status >= 300) continue;
      found.push(...pickPlayableUrls(mir.body));
    } catch {
      /* skip mirror */
    }
  }

  const streams = dedupeStreams(preferStable(found));
  return {
    streams,
    error: streams.length ? null : "no_sources",
  };
}

function episodeCards(series, cover) {
  const posters = series.episodePosters || {};
  const fallback = cover || series.cover_url || series.poster_url;
  return (series.episodeSlugs || []).map((slug) => ({
    id: slug,
    name:
      (series.episodeSlugs || []).length > 1
        ? `${series.name} · ${episodeOrdinal(slug)}`
        : series.name,
    slug,
    cover_url: posters[slug] || fallback,
    views: null,
    link: `/watch/${slug}`,
  }));
}

async function getWatch(slug, { metaOnly = false } = {}) {
  const raw = decodeURIComponent(String(slug || "")).toLowerCase();
  if (!raw || isBlockedText(raw)) return null;

  const asEpisode = isEpisodeSlug(raw);
  const seriesSlug = asEpisode ? seriesSlugFromEpisode(raw) : raw;
  const series = await getSeries(seriesSlug);
  if (!series) {
    if (!asEpisode) return null;
    const { streams, error } = metaOnly
      ? { streams: [], error: null }
      : await extractEpisodeStreams(raw);
    if (error === "blocked") return null;
    return {
      id: raw,
      name: titleFromSlug(seriesSlug),
      slug: raw,
      description: null,
      poster_url: null,
      cover_url: null,
      views: null,
      streams,
      stream_error: error,
      tags: [],
      episodes: [
        {
          id: raw,
          name: titleFromSlug(raw),
          slug: raw,
          cover_url: null,
          views: null,
        },
      ],
    };
  }

  const epSlug = asEpisode ? raw : series.episodeSlugs[0];
  const { streams, error } = metaOnly
    ? { streams: [], error: null }
    : await extractEpisodeStreams(epSlug);

  const catalogItem = catalogState.items.find((x) => x.slug === series.slug);
  const cover =
    series.cover_url || series.poster_url || catalogItem?.cover_url || null;

  return {
    id: series.id,
    name: asEpisode
      ? `${series.name} · ${episodeOrdinal(epSlug)}`
      : series.name,
    slug: asEpisode ? epSlug : series.slug,
    description: series.description,
    poster_url: cover,
    cover_url: cover,
    views: catalogItem?.views ?? null,
    streams,
    stream_error: error,
    tags: (series.tags || []).map((t) => ({
      name: t,
      link: `/hentai-tags/${encodeURIComponent(t)}/0`,
    })),
    episodes: episodeCards(series, cover),
  };
}

async function probeStreams() {
  const items = catalogState.items.length
    ? catalogState.items
    : await loadCatalog();
  const sample =
    items.find((x) => x.slug === "overflow") ||
    items.find((x) => !x.slug.startsWith("3d-")) ||
    items[0];
  if (!sample) return { ok: false, error: "no_catalog" };
  const watch = await getWatch(sample.slug);
  const url = watch?.streams?.[0]?.url;
  if (!url) return { ok: false, error: watch?.stream_error || "no_sources" };
  try {
    const res = await request(url, {
      method: "HEAD",
      referer: `${SITE}/`,
      timeout: 12000,
      maxBytes: 2048,
    });
    const ok = res.status === 200 || res.status === 206;
    return { ok, error: ok ? null : `stream_http_${res.status}` };
  } catch (e) {
    return { ok: false, error: e.message || "stream_failed" };
  }
}

async function listTags() {
  if (catalogState.tags.length) return catalogState.tags;
  return loadHomeTags();
}

async function trending(page = 0) {
  const items = sortForBrowse(await loadCatalog());
  return pageSlice(items, page).map(mapCard);
}

async function search(q, page = 0) {
  const needle = String(q || "").trim();
  if (!needle) return [];
  let hits = [];
  try {
    hits = await searchLive(needle);
  } catch {
    hits = [];
  }
  if (!hits.length) {
    const catalog = await loadCatalog();
    hits = filterCatalog(catalog, { q: needle });
  }
  return pageSlice(sortForBrowse(hits), page).map(mapCard);
}

async function byTag(tag, page = 0) {
  let hits = [];
  try {
    hits = await fetchTagPage(tag, page);
  } catch {
    hits = [];
  }
  if (hits.length) return hits.map(mapCard);
  const catalog = await loadCatalog();
  return pageSlice(filterCatalog(catalog, { tag }), page).map(mapCard);
}

module.exports = {
  SOURCE: "hentaimama",
  PAGE_SIZE,
  loadCatalog,
  trending,
  search,
  byTag,
  listTags,
  getWatch,
  probeStreams,
  catalogSize: () => catalogState.items.length,
  mapCard,
};
