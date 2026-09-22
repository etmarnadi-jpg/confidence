import { Buffer } from "node:buffer";
import { ApiError } from "./errors";

/** D1 rows cap at 2 MB; photos are refused over 1.5 MB (Ethan, 22 Sep 2026). */
export const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export function sniffMime(b: Uint8Array): ImageMime | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (
    b.length > 12 &&
    String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!) === "RIFF" &&
    String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!) === "WEBP"
  )
    return "image/webp";
  return null;
}

/** base64 (optionally a data: URL) → bytes. Throws the §2 errors. */
export function decodeBase64Image(input: string): Uint8Array {
  const comma = input.startsWith("data:") ? input.indexOf(",") : -1;
  const b64 = (comma >= 0 ? input.slice(comma + 1) : input).replace(/\s+/g, "");
  // Size check before decoding: 4 base64 chars carry 3 bytes.
  if (Math.floor((b64.length * 3) / 4) > MAX_PHOTO_BYTES + 3) tooLarge();
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(b64)) {
    throw new ApiError("bad_photo", "The image is not valid base64.");
  }
  // Native decode (nodejs_compat Buffer); a JS loop costs ~100 ms CPU on 1.5 MB.
  const buf = Buffer.from(b64, "base64");
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function checkImage(bytes: Uint8Array): ImageMime {
  if (bytes.length === 0) throw new ApiError("bad_photo", "The image is empty.");
  if (bytes.length > MAX_PHOTO_BYTES) tooLarge();
  const mime = sniffMime(bytes);
  if (!mime) throw new ApiError("bad_photo", "Send a JPEG, PNG or WebP image.");
  return mime;
}

function tooLarge(): never {
  throw new ApiError("photo_too_large", "The photo is over 1.5 MB. Send a smaller one (1024 px JPEG).", {
    max_bytes: MAX_PHOTO_BYTES,
  });
}
