/**
 * Lightweight Node smoke for UpdateChecker semver / versionCode parsing logic
 * (mirrors Kotlin helpers — keep in sync when changing compare rules).
 *
 * Run: node apps/android-shell/scripts/check-update-semver.mjs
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

function parseVersionCodeFromBody(body) {
  const m = String(body).match(/^\s*versionCode\s*[:=]\s*(\d+)\s*$/im);
  return m ? parseInt(m[1], 10) : null;
}

/** Mirrors UpdateChecker tag → versionName (shell-v / v prefixes). */
function versionNameFromTag(tag) {
  const t = String(tag).trim();
  if (!t) return null;
  const name = t.replace(/^shell-/, "").replace(/^v/, "").trim();
  return name || null;
}

/** Mirrors UpdateChecker.parseRelease — returns null when no update / invalid payload. */
function parseRelease(json, localCode, localName) {
  const root = typeof json === "string" ? JSON.parse(json) : json;
  const tag = String(root.tag_name ?? "").trim();
  if (!tag) return null;

  const versionName = versionNameFromTag(tag);
  if (!versionName) return null;

  const body = root.body ?? "";
  const remoteCode = parseVersionCodeFromBody(body);

  const assets = root.assets;
  if (!assets || !Array.isArray(assets)) return null;

  let apkUrl = null;
  for (const a of assets) {
    const name = String(a.name ?? "");
    const url = String(a.browser_download_url ?? "");
    if (name.toLowerCase().endsWith(".apk") && url.trim()) {
      apkUrl = url;
      break;
    }
  }
  if (!apkUrl) return null;

  const newer =
    remoteCode != null ? remoteCode > localCode : isNewerSemver(versionName, localName);
  if (!newer) return null;

  return {
    versionName,
    versionCode: remoteCode,
    apkUrl,
    tag,
  };
}

let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  }
}

assert(isNewerSemver("0.3.0", "0.2.0") === true, "0.3 > 0.2");
assert(isNewerSemver("0.2.0", "0.2.0") === false, "equal semver not newer");
assert(isNewerSemver("0.2.0", "0.3.0") === false, "0.2 < 0.3");
assert(isNewerSemver("v1.0.0", "0.9.9") === true, "v prefix on remote");
assert(parseVersionCodeFromBody("versionCode: 3\nhello") === 3, "versionCode line");
assert(parseVersionCodeFromBody("versionCode=42") === 42, "versionCode equals form");
assert(parseVersionCodeFromBody("no code") === null, "missing versionCode");

assert(versionNameFromTag("shell-v0.3.0") === "0.3.0", "shell-v tag strip");
assert(versionNameFromTag("v1.2.3") === "1.2.3", "v tag strip");

const newerRelease = {
  tag_name: "shell-v0.3.0",
  body: "versionCode: 5\n",
  assets: [{ name: "chetmedia-shell.apk", browser_download_url: "https://example/apk" }],
};
assert(parseRelease(newerRelease, 4, "0.2.0")?.apkUrl === "https://example/apk", "newer via versionCode");

const equalSemverRelease = {
  tag_name: "v0.2.0",
  body: "",
  assets: [{ name: "app.apk", browser_download_url: "https://example/apk" }],
};
assert(parseRelease(equalSemverRelease, 0, "0.2.0") === null, "equal semver → no update");

const equalCodeRelease = {
  tag_name: "v0.9.0",
  body: "versionCode: 10",
  assets: [{ name: "app.apk", browser_download_url: "https://example/apk" }],
};
assert(parseRelease(equalCodeRelease, 10, "0.1.0") === null, "equal versionCode → no update");

const noApkRelease = {
  tag_name: "v0.5.0",
  body: "",
  assets: [{ name: "notes.txt", browser_download_url: "https://example/notes" }],
};
assert(parseRelease(noApkRelease, 1, "0.1.0") === null, "missing APK asset → null");

const emptyAssetsRelease = {
  tag_name: "v0.5.0",
  body: "",
  assets: [],
};
assert(parseRelease(emptyAssetsRelease, 1, "0.1.0") === null, "empty assets → null");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("OK: update semver / versionCode smoke passed");
