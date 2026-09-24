import fs from "node:fs";
import path from "node:path";
import { getDb, getUploadsDir } from "@/lib/db";
import { threads } from "@/lib/db/schema";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

function isImageFilename(filename: string): boolean {
  return IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

function removeUserFiles(kind: "avatars" | "banners", userId: string): number {
  const dir = getUploadsDir(kind);
  const prefix = `${userId}.`;
  let removed = 0;

  for (const filename of fs.readdirSync(dir)) {
    if (!filename.startsWith(prefix) || !isImageFilename(filename)) continue;
    fs.unlinkSync(path.join(dir, filename));
    removed += 1;
  }

  return removed;
}

function threadFilename(value: string | null): string | null {
  const prefix = "/api/threads/file/";
  if (!value?.startsWith(prefix)) return null;
  const filename = value.slice(prefix.length);
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes("..")) return null;
  return filename;
}

/** Remove user-owned profile media before the account row is deleted. */
export function removeUserUploadFiles(userId: string): number {
  return removeUserFiles("avatars", userId) + removeUserFiles("banners", userId);
}

/** Remove thread uploads that are no longer referenced by any thread record. */
export function sweepOrphanThreadUploads(): number {
  const referenced = new Set<string>();
  for (const thread of getDb()
    .select({ imageUrl: threads.imageUrl, thumbnailUrl: threads.thumbnailUrl })
    .from(threads)
    .all()) {
    const image = threadFilename(thread.imageUrl);
    const thumbnail = threadFilename(thread.thumbnailUrl);
    if (image) referenced.add(image);
    if (thumbnail) referenced.add(thumbnail);
  }

  const dir = getUploadsDir("threads");
  let removed = 0;
  for (const filename of fs.readdirSync(dir)) {
    if (!isImageFilename(filename) || referenced.has(filename)) continue;
    fs.unlinkSync(path.join(dir, filename));
    removed += 1;
  }
  return removed;
}