/**
 * Lightweight Node smoke for desktop updater semver / release parsing
 * (mirrors Rust helpers in src-tauri/src/updater.rs — keep in sync).
 *
 * Run: node apps/desktop-shell/scripts/check-update-semver.mjs
 */

function parseSemver(raw) {
  const core = String(raw).trim().replace(/^v/, "").split("-")[0].split("+")[0];
  const parts = core.split(".");
  if (parts.length === 0 || (parts.length === 1 && parts[0] === "")) return null;
  const out = [0, 0, 0];
  for (let i = 0; i < Math.min(3, parts.length); i++) {
    out[i] = parseInt(String(parts[i]).replace(/\D/g, ""), 10) || 0;
  }
  return out;
}

function isNewerSemver(remote, local) {
  const r = parseSemver(remote);
  const l = parseSemver(local);
  if (!r) return false;
  if (!l) return String(remote).trim() !== String(local).trim();
  for (let i = 0; i < 3; i++) {
    if (r[i] !== l[i]) return r[i] > l[i];
  }
  return false;
}

/** Tag → versionName: desktop-v0.1.0 | desktop-0.1.0 | v0.1.0 → 0.1.0 */
function versionNameFromTag(tag) {
  const t = String(tag).trim();
  if (!t) return null;
  let name = t;
  if (name.startsWith("desktop-")) name = name.slice("desktop-".length);
  if (name.startsWith("v")) name = name.slice(1);
  return name.trim() || null;
}

function isDesktopTag(tag) {
  return /^desktop-v/i.test(String(tag).trim()) || /^desktop-\d/i.test(String(tag).trim());
}

function isShellOnlyTag(tag) {
  const t = String(tag).trim().toLowerCase();
  return t.startsWith("shell-v") || t.startsWith("shell-");
}

/** Optional machine line: `desktopVersion: 0.1.0` */
function parseDesktopVersionFromBody(body) {
  const m = String(body).match(/^\s*desktopVersion\s*[:=]\s*([^\s#]+)\s*$/im);
  return m ? m[1].trim().replace(/^v/, "") : null;
}

function versionFromInstallerName(name) {
  const m = String(name).match(/(\d+\.\d+\.\d+)/);
  return m ? m[1] : null;
}

function parseSha256FromBody(body) {
  const m = String(body).match(/^\s*sha256\s*[:=]\s*([a-f0-9]{64})\b/im);
  return m ? m[1].toLowerCase() : null;
}

function normalizeSha256(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  let hex = trimmed;
  if (/^sha-?256:/i.test(trimmed)) hex = trimmed.split(":").slice(1).join(":").trim();
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) return null;
  return hex.toLowerCase();
}

/** Prefer NSIS *-setup.exe, then any .exe, then .msi */
function pickInstallerAsset(assets) {
  if (!Array.isArray(assets)) return null;
  const ranked = [];
  for (const a of assets) {
    const name = String(a.name ?? "");
    const url = String(a.browser_download_url ?? "").trim();
    if (!url) continue;
    const lower = name.toLowerCase();
    if (lower.endsWith("-setup.exe") || (lower.includes("setup") && lower.endsWith(".exe"))) {
      ranked.push({ score: 3, name, url, digest: a.digest });
    } else if (lower.endsWith(".exe")) {
      ranked.push({ score: 2, name, url, digest: a.digest });
    } else if (lower.endsWith(".msi")) {
      ranked.push({ score: 1, name, url, digest: a.digest });
    }
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked[0] || null;
}

/**
 * Given a GitHub Releases list JSON array, pick newest desktop installer newer than local.
 * Mirrors updater::pick_update_from_releases (unified v* + legacy desktop-v*).
 */
function pickUpdateFromReleases(releases, localName) {
  const list = typeof releases === "string" ? JSON.parse(releases) : releases;
  if (!Array.isArray(list)) return null;

  let best = null;
  for (const rel of list) {
    if (rel.draft || rel.prerelease) continue;
    const tag = String(rel.tag_name ?? "").trim();
    if (isShellOnlyTag(tag)) continue;
    const asset = pickInstallerAsset(rel.assets);
    if (!asset) continue;
    const versionName =
      parseDesktopVersionFromBody(rel.body ?? "") ||
      (isDesktopTag(tag) ? versionNameFromTag(tag) : null) ||
      versionFromInstallerName(asset.name);
    if (!versionName) continue;
    if (!isNewerSemver(versionName, localName)) continue;
    const bodySha = parseSha256FromBody(rel.body ?? "");
    const assetSha = normalizeSha256(asset.digest);
    const candidate = {
      versionName,
      tag,
      installerUrl: asset.url,
      assetName: asset.name,
      sha256: assetSha || bodySha,
      releaseNotes: String(rel.body ?? "").slice(0, 800) || null,
    };
    if (!best || isNewerSemver(candidate.versionName, best.versionName)) {
      best = candidate;
    }
  }
  return best;
}

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  }
}

assert(isNewerSemver("0.3.0", "0.2.0") === true, "0.3 > 0.2");
assert(isNewerSemver("0.2.0", "0.2.0") === false, "equal not newer");
assert(isNewerSemver("0.2.0", "0.3.0") === false, "0.2 < 0.3");
assert(isNewerSemver("v1.0.0", "0.9.9") === true, "v prefix");

assert(versionNameFromTag("desktop-v0.1.0") === "0.1.0", "desktop-v strip");
assert(versionNameFromTag("desktop-0.2.0") === "0.2.0", "desktop- strip");
assert(isDesktopTag("desktop-v0.1.0") === true, "desktop tag");
assert(isDesktopTag("shell-v0.2.0") === false, "shell tag ignored");
assert(isShellOnlyTag("shell-v0.2.0") === true, "shell-only");
assert(versionFromInstallerName("ChetMedia_0.1.0_x64-setup.exe") === "0.1.0", "asset semver");

assert(parseDesktopVersionFromBody("desktopVersion: 0.2.0\n") === "0.2.0", "desktopVersion line");
assert(parseSha256FromBody("sha256: " + "a".repeat(64)) === "a".repeat(64), "sha256 line");

const releases = [
  {
    tag_name: "shell-v0.9.0",
    body: "versionCode: 9",
    assets: [{ name: "app.apk", browser_download_url: "https://example/apk" }],
  },
  {
    tag_name: "desktop-v0.1.0",
    body: "desktopVersion: 0.1.0\n",
    assets: [
      {
        name: "ChetMedia_0.1.0_x64-setup.exe",
        browser_download_url: "https://example/setup.exe",
      },
    ],
  },
  {
    tag_name: "desktop-v0.2.0",
    body: "desktopVersion: 0.2.0\n",
    assets: [
      { name: "ChetMedia_0.2.0_x64_en-US.msi", browser_download_url: "https://example/a.msi" },
      {
        name: "ChetMedia_0.2.0_x64-setup.exe",
        browser_download_url: "https://example/setup-0.2.exe",
      },
    ],
  },
];

assert(
  pickUpdateFromReleases(releases, "0.1.0")?.installerUrl === "https://example/setup-0.2.exe",
  "picks newer desktop NSIS over shell + older desktop",
);
assert(pickUpdateFromReleases(releases, "0.2.0") === null, "equal → no update");
assert(pickUpdateFromReleases(releases, "0.3.0") === null, "local newer → no update");

const msiOnly = [
  {
    tag_name: "desktop-v0.3.0",
    body: "",
    assets: [{ name: "ChetMedia.msi", browser_download_url: "https://example/only.msi" }],
  },
];
assert(
  pickUpdateFromReleases(msiOnly, "0.1.0")?.installerUrl === "https://example/only.msi",
  "falls back to MSI",
);

const unified = [
  {
    tag_name: "v0.2.0",
    body: "versionCode: 0\ndesktopVersion: 0.1.0\n",
    assets: [
      { name: "app-release.apk", browser_download_url: "https://example/apk" },
      {
        name: "ChetMedia_0.1.0_x64-setup.exe",
        browser_download_url: "https://example/unified.exe",
      },
    ],
  },
];
assert(pickUpdateFromReleases(unified, "0.1.0") === null, "unified tag does not false-bump desktop");
assert(
  pickUpdateFromReleases(unified, "0.0.9")?.installerUrl === "https://example/unified.exe",
  "unified release offers desktop when older",
);
assert(pickUpdateFromReleases(unified, "0.0.9")?.versionName === "0.1.0", "desktopVersion line wins");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("OK: desktop update semver smoke passed");
