/**
 * Magic-byte sniff for image uploads (avatar / banner / threads).
 * Do not trust `File.type` alone — clients can spoof MIME.
 * Prefer `sanitizeImageUpload` (re-encode + dimension caps) on write paths.
 */

export type AllowedImageMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif";

export type SniffedImage = {
  mime: AllowedImageMime;
  ext: "jpg" | "png" | "webp" | "gif";
};

export type ImageSniffResult =
  | { ok: true; image: SniffedImage }
  | { ok: false; error: "invalid_image" | "type_mismatch" };

const JPEG: SniffedImage = { mime: "image/jpeg", ext: "jpg" };
const PNG: SniffedImage = { mime: "image/png", ext: "png" };
const WEBP: SniffedImage = { mime: "image/webp", ext: "webp" };
const GIF: SniffedImage = { mime: "image/gif", ext: "gif" };

/** Normalize common aliases (`image/jpg` → `image/jpeg`). */
export function normalizeImageMime(raw: string | null | undefined): string {
  const t = (raw || "").trim().toLowerCase();
  if (t === "image/jpg") return "image/jpeg";
  return t;
}

/**
 * Detect JPEG / PNG / WebP / GIF from leading bytes.
 * Returns null for empty or unrecognized payloads.
 */
export function sniffImageMime(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length < 3) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return JPEG;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return PNG;
  }

  // GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return GIF;
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return WEBP;
  }

  return null;
}

/**
 * Validate upload bytes. Always requires recognizable magic bytes.
 * If `declaredMime` is non-empty, it must match the sniffed type (spoof reject).
 */
export function validateImageUpload(
  bytes: Uint8Array,
  declaredMime?: string | null,
): ImageSniffResult {
  const image = sniffImageMime(bytes);
  if (!image) return { ok: false, error: "invalid_image" };

  const declared = normalizeImageMime(declaredMime);
  if (declared && declared !== image.mime) {
    return { ok: false, error: "type_mismatch" };
  }

  return { ok: true, image };
}
