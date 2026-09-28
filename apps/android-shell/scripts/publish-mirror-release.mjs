#!/usr/bin/env node
/**
 * Publish a signed (or debug) APK to the public APK Releases home:
 *   https://github.com/Nanda070/chetmedia.com/releases
 *
 * Requires:
 *   - `gh` CLI on PATH
 *   - GH_TOKEN / CHETMEDIA_RELEASES_PAT with contents:write on Nanda070/chetmedia.com
 *
 * Never prints token values. Never commits secrets.
 *
 * Usage:
 *   node scripts/publish-mirror-release.mjs \
 *     --apk path/to/app-release.apk \
 *     --tag v0.2.0 \
 *     [--notes path/to/NOTES.md] \
 *     [--title "ChetMedia shell 0.2.0"] \
 *     [--repo Nanda070/chetmedia.com]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function usage(exit = 1) {
  console.error(`Usage: node publish-mirror-release.mjs --apk <file> --tag <semver-tag> [--notes <file>] [--title <str>] [--repo owner/name]`);
  process.exit(exit);
}

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  const v = process.argv[i + 1];
  if (!v || v.startsWith("-")) usage();
  return v;
}

const apk = argValue("--apk");
const tag = argValue("--tag");
const notesPath = argValue("--notes");
const title = argValue("--title") || (tag ? `ChetMedia ${tag.replace(/^shell-/, "").replace(/^v/, "")}` : null);
const repo = argValue("--repo") || "Nanda070/chetmedia.com";

if (!apk || !tag) usage();
if (!fs.existsSync(apk)) {
  console.error("APK not found:", apk);
  process.exit(1);
}

const token = process.env.CHETMEDIA_RELEASES_PAT || process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  console.error(
    "Missing CHETMEDIA_RELEASES_PAT (or GH_TOKEN). Set a fine-scoped PAT with contents:write on",
    repo,
    "— value never committed.",
  );
  process.exit(1);
}

const env = { ...process.env, GH_TOKEN: token, GITHUB_TOKEN: token };

function gh(args) {
  const r = spawnSync("gh", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (r.status !== 0) {
    const err = (r.stderr || r.stdout || "").trim();
    // Scrub accidental token echo (should not happen with gh)
    console.error(err.replaceAll(token, "***"));
    process.exit(r.status ?? 1);
  }
  return (r.stdout || "").trim();
}

const absApk = path.resolve(apk);
let notesArgs = [];
if (notesPath) {
  if (!fs.existsSync(notesPath)) {
    console.error("Notes file not found:", notesPath);
    process.exit(1);
  }
  notesArgs = ["--notes-file", path.resolve(notesPath)];
} else {
  notesArgs = [
    "--notes",
    [
      `ChetMedia Android / Android TV shell **${tag}**.`,
      "",
      "Sideload via this Release asset. Site: https://chetmedia.com",
      "Unknown sources / «установка из этого источника» required on device.",
    ].join("\n"),
  ];
}

// Create or reuse release, then upload/replace asset
const view = spawnSync("gh", ["release", "view", tag, "--repo", repo], {
  env,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});

if (view.status !== 0) {
  console.log(`Creating release ${tag} on ${repo}…`);
  gh([
    "release",
    "create",
    tag,
    absApk,
    "--repo",
    repo,
    "--title",
    title,
    ...notesArgs,
  ]);
} else {
  console.log(`Release ${tag} exists on ${repo}; uploading APK…`);
  // --clobber replaces same-named asset
  gh([
    "release",
    "upload",
    tag,
    absApk,
    "--repo",
    repo,
    "--clobber",
  ]);
}

console.log(`OK: ${path.basename(absApk)} → https://github.com/${repo}/releases/tag/${tag}`);
