/**
 * Lightweight Node smoke for UpdateChecker semver / versionCode parsing logic
 * (mirrors Kotlin helpers — keep in sync when changing compare rules).
 *
 * Run: node apps/android-shell/scripts/check-update-semver.mjs
 */
function parseSemver(raw) {
  const core = String(raw).trim().replace(/^v/, "").split("-")[0].split("+")[0];
  const parts = core.split(".");
  const out = [0, 0, 0];
  for (let i = 0; i < Math.min(3, parts.length); i++) {
    out[i] = parseInt(String(parts[i]).replace(/\D/g, ""), 10) || 0;
  }
  return out;
}

function isNewerSemver(remote, local) {
  const r = parseSemver(remote);
  const l = parseSemver(local);
  for (let i = 0; i < 3; i++) {
    if (r[i] !== l[i]) return r[i] > l[i];
  }
  return false;
}

function parseVersionCodeFromBody(body) {
  const m = String(body).match(/^\s*versionCode\s*[:=]\s*(\d+)\s*$/im);
  return m ? parseInt(m[1], 10) : null;
}

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
}

assert(isNewerSemver("0.3.0", "0.2.0") === true, "0.3 > 0.2");
assert(isNewerSemver("0.2.0", "0.2.0") === false, "equal not newer");
assert(isNewerSemver("0.2.0", "0.3.0") === false, "0.2 < 0.3");
assert(isNewerSemver("v1.0.0", "0.9.9") === true, "v prefix");
assert(parseVersionCodeFromBody("versionCode: 3\nhello") === 3, "versionCode line");
assert(parseVersionCodeFromBody("no code") === null, "missing versionCode");

console.log("OK: update semver / versionCode smoke passed");
