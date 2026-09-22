import { ApiError } from "./errors";
import { checkImage, decodeBase64Image, type ImageMime } from "./photos";

/** A photo from a request body. Lives only in memory for the request unless the scan is saved. */
export interface ScanImage {
  bytes: Uint8Array;
  mime: ImageMime;
  base64: string;
}

/** base64 or data: URL → checked image (JPEG/PNG/WebP, ≤ 1.5 MB). Throws 400 bad_photo / 413 photo_too_large. */
export function readImage(input: string, field: string): ScanImage {
  try {
    const bytes = decodeBase64Image(input);
    const mime = checkImage(bytes);
    const comma = input.startsWith("data:") ? input.indexOf(",") : -1;
    const base64 = (comma >= 0 ? input.slice(comma + 1) : input).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    return { bytes, mime, base64 };
  } catch (err) {
    if (err instanceof ApiError) err.extra = { ...(err.extra ?? {}), field };
    throw err;
  }
}
