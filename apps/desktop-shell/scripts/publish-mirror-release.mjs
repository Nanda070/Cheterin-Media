#!/usr/bin/env node
/**
 * Publish Windows desktop installers to the public Releases home:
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
 *     --tag desktop-v0.1.0 \
 *     [--notes path/to/NOTES.md] \
 *     [--title "ChetMedia Desktop 0.1.0"] \
 *     [--repo Nanda070/chetmedia.com] \
 *     path/to/setup.exe [path/to/app.msi ...]
 *
 * Or legacy single-asset flags:
 *   --exe path/to/setup.exe
 *   --msi path/to/app.msi
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function usage(exit = 1) {
  console.error(
    `Usage: node publish-mirror-release.mjs --tag <desktop-vX.Y.Z> [--notes <file>] [--title <str>] [--repo owner/name] [--exe <file>] [--msi <file>] [asset...]`,
  );
  process.exit(exit);
}

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  const v = process.argv[i + 1];
  if (!v || v.startsWith("-")) usage();
  return v;
}

const tag = argValue("--tag");
const notesPath = argValue("--notes");
const title =
  argValue("--title") ||
  (tag ? `ChetMedia ${tag.replace(/^desktop-/, "").replace(/^v/, "")}` : null);
const repo = argValue("--repo") || "Nanda070/chetmedia.com";
const exeFlag = argValue("--exe");
const msiFlag = argValue("--msi");

if (!tag) usage();

if (!/^desktop-v/.test(tag) && !/^v\d/.test(tag)) {
  console.warn(
    `Warning: tag "${tag}" does not look like v* / desktop-v* (prefer unified vX.Y.Z). Continuing anyway.`,
  );
}

const flagAssets = [exeFlag, msiFlag].filter(Boolean);
const positional = process.argv.slice(2).filter((a, i, arr) => {
  if (a.startsWith("-")) return false;
  const prev = arr[i - 1];
  if (
    prev === "--tag" ||
    prev === "--notes" ||
    prev === "--title" ||
    prev === "--repo" ||
    prev === "--exe" ||
    prev === "--msi"
  ) {
    return false;
  }
  return true;
});

const assets = [...flagAssets, ...positional].map((p) => path.resolve(p));
if (assets.length === 0) usage();

for (const a of assets) {
  if (!fs.existsSync(a)) {
    console.error("Asset not found:", a);
    process.exit(1);
  }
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
    console.error(err.replaceAll(token, "***"));
    process.exit(r.status ?? 1);
  }
  return (r.stdout || "").trim();
}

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
      `ChetMedia Desktop **${tag}**.`,
      "",
      "desktopVersion: " + tag.replace(/^desktop-/, "").replace(/^v/, ""),
      "",
      "Install via this Release asset (NSIS `.exe` preferred). Site: https://chetmedia.com",
      "Windows SmartScreen may warn on first run for unsigned / new publishers.",
    ].join("\n"),
  ];
}

const view = spawnSync("gh", ["release", "view", tag, "--repo", repo], {
  env,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});

if (view.status !== 0) {
  console.log(`Creating release ${tag} on ${repo}…`);
  gh(["release", "create", tag, ...assets, "--repo", repo, "--title", title, ...notesArgs]);
} else {
  console.log(`Release ${tag} exists on ${repo}; uploading assets…`);
  for (const a of assets) {
    gh(["release", "upload", tag, a, "--repo", repo, "--clobber"]);
  }
}

console.log(
  `OK: ${assets.map((a) => path.basename(a)).join(", ")} → https://github.com/${repo}/releases/tag/${tag}`,
);
