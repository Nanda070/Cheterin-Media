/**
 * Image upload sanitization: magic-byte sniff → sharp decode/re-encode.
 * Strips EXIF/XMP/ICC (sharp default), enforces pixel/dimension caps, fail-closed.
 */

import sharp from "sharp";
import {
  type AllowedImageMime,
  type SniffedImage,
  validateImageUpload,
} from "@/lib/uploads/sniff";

export type ImageSanitizeError =
  | "invalid_image"
  | "type_mismatch"
  | "too_large_dimensions";

export type ImageSanitizeResult =
  | { ok: true; buffer: Buffer; image: SniffedImage }
  | { ok: false; error: ImageSanitizeError };

export type ImageSanitizeLimits = {
  /** Longest edge after resize (fit inside). */
  maxEdge: number;
  /** Reject if width × height × pages exceeds this (decompression bomb). */
  maxPixels: number;
};

/**
 * Presets for avatar / banner / thread uploads.
 * `maxPixels` is a decompression-bomb ceiling (reject); oversize-but-valid
 * images under that ceiling are resized to `maxEdge` (happy path kept).
 */
export const UPLOAD_SANITIZE_LIMITS = {
  avatar: { maxEdge: 1024, maxPixels: 25_000_000 } satisfies ImageSanitizeLimits,
  banner: { maxEdge: 2560, maxPixels: 40_000_000 } satisfies ImageSanitizeLimits,
  thread: { maxEdge: 4096, maxPixels: 50_000_000 } satisfies ImageSanitizeLimits,
} as const;

export type UploadSanitizeKind = keyof typeof UPLOAD_SANITIZE_LIMITS;

async function reencode(
  input: Buffer,
  mime: AllowedImageMime,
  limits: ImageSanitizeLimits,
): Promise<Buffer> {
  const animated = mime === "image/gif";
  const base = sharp(input, {
    failOn: "error",
    animated,
    limitInputPixels: limits.maxPixels,
  });

  const meta = await base.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width < 1 || height < 1) {
    throw new Error("missing_dimensions");
  }

  const pages = Math.max(1, meta.pages ?? 1);
  if (width * height * pages > limits.maxPixels) {
    const err = new Error("too_large_dimensions");
    (err as Error & { code?: string }).code = "too_large_dimensions";
    throw err;
  }

  // Fresh pipeline: rotate() applies EXIF orientation then drops metadata.
  let pipeline = sharp(input, {
    failOn: "error",
    animated,
    limitInputPixels: limits.maxPixels,
  }).rotate();

  if (width > limits.maxEdge || height > limits.maxEdge) {
    pipeline = pipeline.resize({
      width: limits.maxEdge,
      height: limits.maxEdge,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  switch (mime) {
    case "image/jpeg":
      return pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    case "image/png":
      return pipeline.png({ compressionLevel: 8 }).toBuffer();
    case "image/webp":
      return pipeline.webp({ quality: 85 }).toBuffer();
    case "image/gif":
      return pipeline.gif().toBuffer();
    default: {
      const _exhaustive: never = mime;
      throw new Error(`unsupported_mime:${_exhaustive}`);
    }
  }
}

/**
 * Validate magic bytes (+ optional declared MIME), then decode/re-encode via sharp.
 * Corrupt / polyglot / oversized pixel bombs → fail closed.
 */
export async function sanitizeImageUpload(
  bytes: Uint8Array,
  declaredMime: string | null | undefined,
  limits: ImageSanitizeLimits,
): Promise<ImageSanitizeResult> {
  const checked = validateImageUpload(bytes, declaredMime);
  if (!checked.ok) return checked;

  const input = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);

  try {
    const buffer = await reencode(input, checked.image.mime, limits);
    // Confirm output still looks like the intended format.
    const out = validateImageUpload(buffer, checked.image.mime);
    if (!out.ok) return { ok: false, error: "invalid_image" };
    return { ok: true, buffer, image: out.image };
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "too_large_dimensions") {
      return { ok: false, error: "too_large_dimensions" };
    }
    // sharp uses ERR_INPUT_TOO_LARGE / similar for pixel limits
    const msg = err instanceof Error ? err.message : String(err);
    if (/input.?too.?large|pixel|limitInputPixels/i.test(msg)) {
      return { ok: false, error: "too_large_dimensions" };
    }
    return { ok: false, error: "invalid_image" };
  }
}

export function sanitizeErrorStatus(error: ImageSanitizeError): {
  error: string;
  status: number;
} {
  switch (error) {
    case "type_mismatch":
      return { error: "type_mismatch", status: 400 };
    case "too_large_dimensions":
      return { error: "too_large_dimensions", status: 400 };
    case "invalid_image":
    default:
      return { error: "only_images", status: 400 };
  }
}
