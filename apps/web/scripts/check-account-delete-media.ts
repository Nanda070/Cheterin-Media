import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-account-delete-"));
const uploads = path.join(root, "data", "uploads");
const userId = "user-delete-check";
const originalCwd = process.cwd();

for (const kind of ["avatars", "banners", "threads"]) {
  fs.mkdirSync(path.join(uploads, kind), { recursive: true });
}

fs.writeFileSync(path.join(uploads, "avatars", `${userId}.png`), "avatar");
fs.writeFileSync(path.join(uploads, "avatars", "other-user.png"), "keep");
fs.writeFileSync(path.join(uploads, "banners", `${userId}.webp`), "banner");
fs.writeFileSync(path.join(uploads, "threads", "orphan.png"), "orphan");

async function main() {
  try {
    process.chdir(root);
    process.env.DATABASE_URL = `file:${path.join(root, "data", "check.db")}`;
    const { removeUserUploadFiles, sweepOrphanThreadUploads } = await import(
      "@/lib/uploads/cleanup"
    );

    assert.equal(removeUserUploadFiles(userId), 2);
    assert.equal(fs.existsSync(path.join(uploads, "avatars", `${userId}.png`)), false);
    assert.equal(fs.existsSync(path.join(uploads, "banners", `${userId}.webp`)), false);
    assert.equal(fs.existsSync(path.join(uploads, "avatars", "other-user.png")), true);
    assert.equal(sweepOrphanThreadUploads(), 1);
    assert.equal(fs.existsSync(path.join(uploads, "threads", "orphan.png")), false);
    console.log("account-delete-media: all invariants passed");
  } finally {
    const { closeDb } = await import("@/lib/db");
    closeDb();
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

void main();