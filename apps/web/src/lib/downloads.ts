/** Public Releases home for APK / desktop installs (no auth). */
export const DOWNLOADS_RELEASES_URL =
  "https://github.com/Nanda070/chetmedia.com/releases";

export const DOWNLOADS_RELEASES_LATEST_URL = `${DOWNLOADS_RELEASES_URL}/latest`;

/** GitHub Releases API (list) — same repo the desktop updater uses. */
export const DOWNLOADS_RELEASES_API =
  "https://api.github.com/repos/Nanda070/chetmedia.com/releases";

export type DownloadsAsset = {
  version: string;
  tag: string;
  /** Direct browser_download_url for the preferred installer / APK. */
  url: string;
  assetName: string;
};

type GhAsset = {
  name?: string;
  browser_download_url?: string;
};

type GhRelease = {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GhAsset[];
};

function stripDesktopTag(tag: string): string | null {
  let name = tag.trim();
  if (name.toLowerCase().startsWith("desktop-")) {
    name = name.slice("desktop-".length);
  }
  if (name.startsWith("v")) name = name.slice(1);
  return name.trim() || null;
}

function isDesktopTag(tag: string): boolean {
  const t = tag.trim().toLowerCase();
  return t.startsWith("desktop-v") || /^desktop-\d/.test(t);
}

function isShellTag(tag: string): boolean {
  const t = tag.trim().toLowerCase();
  return t.startsWith("shell-v") || /^v\d/.test(t);
}

function pickDesktopAsset(assets: GhAsset[] | undefined): GhAsset | null {
  if (!assets?.length) return null;
  let best: { score: number; asset: GhAsset } | null = null;
  for (const a of assets) {
    const name = String(a.name ?? "");
    const url = String(a.browser_download_url ?? "").trim();
    if (!url) continue;
    const lower = name.toLowerCase();
    let score = 0;
    if (lower.endsWith("-setup.exe") || (lower.includes("setup") && lower.endsWith(".exe"))) {
      score = 3;
    } else if (lower.endsWith(".exe")) {
      score = 2;
    } else if (lower.endsWith(".msi")) {
      score = 1;
    } else {
      continue;
    }
    if (!best || score > best.score) best = { score, asset: a };
  }
  return best?.asset ?? null;
}

function pickApkAsset(assets: GhAsset[] | undefined): GhAsset | null {
  if (!assets?.length) return null;
  for (const a of assets) {
    const name = String(a.name ?? "").toLowerCase();
    const url = String(a.browser_download_url ?? "").trim();
    if (name.endsWith(".apk") && url) return a;
  }
  return null;
}

function parseSemver(raw: string): [number, number, number] | null {
  const core = String(raw).trim().replace(/^v/, "").split("-")[0].split("+")[0];
  const parts = core.split(".");
  if (!parts.length || (parts.length === 1 && parts[0] === "")) return null;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < Math.min(3, parts.length); i++) {
    out[i] = parseInt(String(parts[i]).replace(/\D/g, ""), 10) || 0;
  }
  return out;
}

function isNewerSemver(a: string, b: string): boolean {
  const ra = parseSemver(a);
  const rb = parseSemver(b);
  if (!ra) return false;
  if (!rb) return a.trim() !== b.trim();
  for (let i = 0; i < 3; i++) {
    if (ra[i] !== rb[i]) return ra[i] > rb[i];
  }
  return false;
}

/**
 * Fetch public Releases list and pick the newest desktop-v* installer when present.
 * Soft-fails to null (page stays on Releases link). Cached ~5 min.
 */
export async function fetchLatestDesktopInstaller(): Promise<DownloadsAsset | null> {
  try {
    const res = await fetch(`${DOWNLOADS_RELEASES_API}?per_page=30`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "ChetMedia-DownloadsPage",
      },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const list = (await res.json()) as GhRelease[];
    if (!Array.isArray(list)) return null;

    let best: DownloadsAsset | null = null;
    for (const rel of list) {
      if (rel.draft || rel.prerelease) continue;
      const tag = String(rel.tag_name ?? "").trim();
      if (!isDesktopTag(tag)) continue;
      const version = stripDesktopTag(tag);
      if (!version) continue;
      const asset = pickDesktopAsset(rel.assets);
      const url = String(asset?.browser_download_url ?? "").trim();
      if (!url) continue;
      const candidate: DownloadsAsset = {
        version,
        tag,
        url,
        assetName: String(asset?.name ?? ""),
      };
      if (!best || isNewerSemver(candidate.version, best.version)) {
        best = candidate;
      }
    }
    return best;
  } catch {
    return null;
  }
}

/**
 * Newest shell / APK release asset when present (shell-v* or v* with .apk).
 */
export async function fetchLatestAndroidApk(): Promise<DownloadsAsset | null> {
  try {
    const res = await fetch(`${DOWNLOADS_RELEASES_API}?per_page=30`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "ChetMedia-DownloadsPage",
      },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const list = (await res.json()) as GhRelease[];
    if (!Array.isArray(list)) return null;

    let best: DownloadsAsset | null = null;
    for (const rel of list) {
      if (rel.draft || rel.prerelease) continue;
      const tag = String(rel.tag_name ?? "").trim();
      if (!isShellTag(tag) && !tag.toLowerCase().startsWith("shell-")) continue;
      // Prefer shell-v*; skip pure desktop tags
      if (isDesktopTag(tag)) continue;
      const asset = pickApkAsset(rel.assets);
      const url = String(asset?.browser_download_url ?? "").trim();
      if (!url) continue;
      let version = tag.trim();
      if (version.toLowerCase().startsWith("shell-")) version = version.slice("shell-".length);
      if (version.startsWith("v")) version = version.slice(1);
      const candidate: DownloadsAsset = {
        version: version || tag,
        tag,
        url,
        assetName: String(asset?.name ?? ""),
      };
      if (!best || isNewerSemver(candidate.version, best.version)) {
        best = candidate;
      }
    }
    return best;
  } catch {
    return null;
  }
}
