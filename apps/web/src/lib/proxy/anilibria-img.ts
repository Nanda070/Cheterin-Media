import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { anilibriaReleaseIdFromPath, shikimoriPosterForAnilibria } from "@/lib/proxy/al-shiki-poster";

/**
 * AniLibria image relay.
 *
 * BunnyCDN edges behind cdn.anilibria.top / anilibria.top / aniliberty.top
 * intermittently answer `200 image/jpeg` with a 32-byte JSON stub
 * (`{ 'data': 'queue accepted, OK' }`) and cache it for 7 days — so which
 * host works depends on the visitor's edge. We fetch server-side, try every
 * host, accept only real image bytes, and keep a bounded disk cache.
 */

const DEFAULT_HOSTS = ["aniliberty.top", "cdn.anilibria.top", "anilibria.top"];

export const ANILIBRIA_IMG_HOSTS: string[] = (
  process.env.ANILIBRIA_IMG_UPSTREAMS || DEFAULT_HOSTS.join(",")
)
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

const MAX_BYTES = 5 * 1024 * 1024;
const MIN_BYTES = 1024;
const FETCH_TIMEOUT_MS = 6000;
const MAX_UPSTREAM_CONCURRENT = 8;
const NEGATIVE_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX_BYTES =
  Math.max(Number(process.env.IMG_CACHE_MAX_MB) || 256, 16) * 1024 * 1024;
const TRIM_EVERY_WRITES = 50;

const SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const EXT_RE = /\.(jpe?g|png|webp)$/i;

export type ImgBody = { bytes: Buffer; contentType: string };

/** `["storage","releases","posters","392","x.jpg"]` → `/storage/…/x.jpg`, or null. */
export function safeAnilibriaPath(segments: string[]): string | null {
  if (!segments.length || segments.length > 12) return null;
  if (segments[0] !== "storage") return null;
  for (const s of segments) {
    if (!SEGMENT_RE.test(s) || s === "." || s === "..") return null;
  }
  const last = segments[segments.length - 1]!;
  if (!EXT_RE.test(last)) return null;
  return `/${segments.join("/")}`;
}

/** Real image magic bytes — rejects the JSON "queue accepted" stub. */
export function sniffImageType(buf: Buffer): string | null {
  if (buf.length < MIN_BYTES) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.readUInt32BE(0) === 0x89504e47) return "image/png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

function cacheDir() {
  return path.join(process.cwd(), "data", "img-cache");
}

function cacheKey(p: string) {
  return createHash("sha1").update(p).digest("hex");
}

function readCached(p: string): ImgBody | null {
  const file = path.join(cacheDir(), cacheKey(p));
  try {
    const bytes = fs.readFileSync(file);
    const contentType = sniffImageType(bytes);
    if (!contentType) return null;
    return { bytes, contentType };
  } catch {
    return null;
  }
}

let writesSinceTrim = 0;

function trimCache() {
  const dir = cacheDir();
  let entries: { file: string; size: number; mtime: number }[];
  try {
    entries = fs.readdirSync(dir).flatMap((name) => {
      const file = path.join(dir, name);
      try {
        const st = fs.statSync(file);
        return st.isFile() ? [{ file, size: st.size, mtime: st.mtimeMs }] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return;
  }
  let total = entries.reduce((n, e) => n + e.size, 0);
  if (total <= CACHE_MAX_BYTES) return;
  entries.sort((a, b) => a.mtime - b.mtime);
  // Trim to 80% so we don't re-trim on every write near the cap.
  const target = CACHE_MAX_BYTES * 0.8;
  for (const e of entries) {
    if (total <= target) break;
    try {
      fs.unlinkSync(e.file);
      total -= e.size;
    } catch {
      /* ignore */
    }
  }
}

function writeCached(p: string, bytes: Buffer) {
  try {
    const dir = cacheDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, cacheKey(p));
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, file);
    if (++writesSinceTrim >= TRIM_EVERY_WRITES) {
      writesSinceTrim = 0;
      trimCache();
    }
  } catch {
    /* cache is best-effort */
  }
}

let upstreamActive = 0;
const upstreamWaiters: (() => void)[] = [];

async function withUpstreamSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (upstreamActive >= MAX_UPSTREAM_CONCURRENT) {
    await new Promise<void>((resolve) => upstreamWaiters.push(resolve));
  }
  upstreamActive++;
  try {
    return await fn();
  } finally {
    upstreamActive--;
    upstreamWaiters.shift()?.();
  }
}

async function fetchImage(url: string): Promise<ImgBody | null> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "image/avif,image/webp,image/*;q=0.9,*/*;q=0.5" },
    });
    if (!res.ok || !res.body) return null;
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > 0 && declared < MIN_BYTES) {
      await res.body.cancel().catch(() => {});
      return null;
    }
    if (declared > MAX_BYTES) {
      await res.body.cancel().catch(() => {});
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;
    const contentType = sniffImageType(buf);
    return contentType ? { bytes: buf, contentType } : null;
  } catch {
    return null;
  }
}

const SHIKIMORI_IMG_HOST = process.env.NEXT_PUBLIC_SHIKIMORI_IMG_HOST || "shikimori.io";

const inflight = new Map<string, Promise<ImgBody | null>>();
const negative = new Map<string, number>();

/**
 * Cached or freshly fetched image; null when every upstream returned junk.
 * AniLibria origin answers datacenter IPs (our VPS) with the stub for most
 * posters, so `malId` enables a Shikimori poster as the last resort.
 */
export async function loadAnilibriaImage(
  p: string,
  opts?: { malId?: string | null },
): Promise<ImgBody | null> {
  const cached = readCached(p);
  if (cached) return cached;

  const malId = opts?.malId && /^\d{1,9}$/.test(opts.malId) ? opts.malId : null;
  const key = `${p}|${malId || ""}`;

  const failedAt = negative.get(key);
  if (failedAt && Date.now() - failedAt < NEGATIVE_TTL_MS) return null;

  const pending = inflight.get(key);
  if (pending) return pending;

  const job = withUpstreamSlot(async () => {
    const sources = ANILIBRIA_IMG_HOSTS.map((host) => `https://${host}${p}`);
    if (malId) sources.push(`https://${SHIKIMORI_IMG_HOST}/system/animes/original/${malId}.jpg`);
    for (const url of sources) {
      const hit = await fetchImage(url);
      if (hit) {
        writeCached(p, hit.bytes);
        negative.delete(key);
        return hit;
      }
    }
    // No mal hint (lists, profiles, schedule…): map the release id → Shikimori poster.
    const alId = malId ? null : anilibriaReleaseIdFromPath(p);
    const shikiUrl = alId ? await shikimoriPosterForAnilibria(alId) : null;
    if (shikiUrl) {
      const hit = await fetchImage(shikiUrl);
      if (hit) {
        writeCached(p, hit.bytes);
        negative.delete(key);
        return hit;
      }
    }
    if (negative.size > 5000) negative.clear();
    negative.set(key, Date.now());
    return null;
  }).finally(() => inflight.delete(key));

  inflight.set(key, job);
  return job;
}

/** True when the request would be served from disk (skip rate limit). */
export function isAnilibriaImageCached(p: string): boolean {
  try {
    return fs.statSync(path.join(cacheDir(), cacheKey(p))).isFile();
  } catch {
    return false;
  }
}
