/**
 * Invariant checks for account-delete media cleanup (AUDIT-PLAN D7):
 *   - removeUserUploadFiles deletes avatars/{userId}.* + banners/{userId}.*
 *   - other users' profile files are untouched
 *   - sweepOrphanThreadUploads keeps DB-referenced thread images
 *   - orphan thread files are removed; second sweep is idempotent
 *   - after user delete (cascade threads), former thread images become orphans
 *
 * Usage (from apps/web): npm run check:account-delete-media
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-account-delete-"));
const uploads = path.join(root, "data", "uploads");
const userId = "user-delete-check";
const otherUserId = "other-user-keep";
const originalCwd = process.cwd();

for (const kind of ["avatars", "banners", "threads"]) {
  fs.mkdirSync(path.join(uploads, kind), { recursive: true });
}

fs.writeFileSync(path.join(uploads, "avatars", `${userId}.png`), "avatar");
fs.writeFileSync(path.join(uploads, "avatars", `${otherUserId}.png`), "keep");
fs.writeFileSync(path.join(uploads, "banners", `${userId}.webp`), "banner");
fs.writeFileSync(path.join(uploads, "threads", "orphan.png"), "orphan");
fs.writeFileSync(path.join(uploads, "threads", "kept.png"), "kept");

async function main() {
  try {
    process.chdir(root);
    process.env.DATABASE_URL = `file:${path.join(root, "data", "check.db")}`;

    const { getDb, closeDb } = await import("@/lib/db");
    const { users, threads } = await import("@/lib/db/schema");
    const { removeUserUploadFiles, sweepOrphanThreadUploads } = await import(
      "@/lib/uploads/cleanup"
    );

    const db = getDb();
    const now = new Date();
    db.insert(users)
      .values({
        id: userId,
        email: "delete-check@example.test",
        username: "delete_check",
        passwordHash: "not-a-real-hash",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    db.insert(threads)
      .values({
        id: randomUUID(),
        publicId: "kept-thread",
        title: "kept",
        description: "",
        imageUrl: "/api/threads/file/kept.png",
        thumbnailUrl: null,
        authorUserId: userId,
        authorUsername: "delete_check",
        authorDisplayName: null,
        status: "published",
        pinned: false,
        discordMessageId: null,
        publishedAt: now,
        createdAt: now,
      })
      .run();

    assert.equal(removeUserUploadFiles(userId), 2);
    assert.equal(fs.existsSync(path.join(uploads, "avatars", `${userId}.png`)), false);
    assert.equal(fs.existsSync(path.join(uploads, "banners", `${userId}.webp`)), false);
    assert.equal(fs.existsSync(path.join(uploads, "avatars", `${otherUserId}.png`)), true);

    assert.equal(sweepOrphanThreadUploads(), 1);
    assert.equal(fs.existsSync(path.join(uploads, "threads", "orphan.png")), false);
    assert.equal(fs.existsSync(path.join(uploads, "threads", "kept.png")), true);
    assert.equal(sweepOrphanThreadUploads(), 0, "orphan sweep is idempotent");

    db.delete(users).where(eq(users.id, userId)).run();
    assert.equal(sweepOrphanThreadUploads(), 1, "cascade-deleted thread frees image");
    assert.equal(fs.existsSync(path.join(uploads, "threads", "kept.png")), false);
    assert.equal(sweepOrphanThreadUploads(), 0);

    closeDb();
    console.log("account-delete-media: all invariants passed");
  } finally {
    try {
      const { closeDb } = await import("@/lib/db");
      closeDb();
    } catch {
      // already closed or never opened
    }
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

void main();
