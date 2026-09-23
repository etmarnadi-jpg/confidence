import { Buffer } from "node:buffer";
import { ApiError } from "./errors";

/**
 * Photo storage budget (Phase A, R10): D1 is 500 MB per database on the free plan, so a
 * photo is refused over 400 KB (the client resizes to 1024 px JPEG q75, 100–300 KB) and
 * an avatar over 200 KB (256 × 256 JPEG q80, 20–40 KB). Per user at most 24 progress
 * photos and 24 saved scan photos: the next one is refused (409 photo_limit), nothing
 * is deleted for the user. 400 MB of photos ≈ 1,500 photos ≈ 60 users at the caps.
 */
export const MAX_PHOTO_BYTES = 400 * 1024;
export const MAX_AVATAR_BYTES = 200 * 1024;
export const MAX_PROGRESS_PHOTOS = 24;
export const MAX_SAVED_SCAN_PHOTOS = 24;
export const PHOTO_BUDGET_MB = 400;

const kb = (n: number) => `${Math.round(n / 1024)} KB`;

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
export function decodeBase64Image(input: string, max: number = MAX_PHOTO_BYTES): Uint8Array {
  const comma = input.startsWith("data:") ? input.indexOf(",") : -1;
  const b64 = (comma >= 0 ? input.slice(comma + 1) : input).replace(/\s+/g, "");
  // Size check before decoding: 4 base64 chars carry 3 bytes.
  if (Math.floor((b64.length * 3) / 4) > max + 3) tooLarge(max);
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(b64)) {
    throw new ApiError("bad_photo", "The image is not valid base64.");
  }
  // Native decode (nodejs_compat Buffer); a JS loop costs ~100 ms CPU on 1.5 MB.
  const buf = Buffer.from(b64, "base64");
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function checkImage(bytes: Uint8Array, max: number = MAX_PHOTO_BYTES): ImageMime {
  if (bytes.length === 0) throw new ApiError("bad_photo", "The image is empty.");
  if (bytes.length > max) tooLarge(max);
  const mime = sniffMime(bytes);
  if (!mime) throw new ApiError("bad_photo", "Send a JPEG, PNG or WebP image.");
  return mime;
}

export function tooLarge(max: number = MAX_PHOTO_BYTES): never {
  const hint = max === MAX_AVATAR_BYTES ? "a 256 px JPEG" : "a 1024 px JPEG";
  throw new ApiError("photo_too_large", `The photo is over ${kb(max)}. Send a smaller one (${hint}).`, { max_bytes: max });
}

/** 409 photo_limit when the user already keeps `max` photos of these kinds and wants to add `adding` more. */
export async function checkPhotoCount(db: D1Database, userId: string, kinds: string[], adding: number, max: number, what: string): Promise<void> {
  if (adding <= 0) return;
  const r = await db
    .prepare(`SELECT COUNT(*) AS n FROM photos WHERE user_id = ? AND kind IN (${kinds.map(() => "?").join(", ")})`)
    .bind(userId, ...kinds)
    .first<{ n: number }>();
  if ((r?.n ?? 0) + adding > max) {
    throw new ApiError("photo_limit", `You keep ${max} ${what} at most. Delete one to add another.`, { limit: max });
  }
}

// ---------------------------------------------------------------- photo bytes in and out of D1, cheaply
// D1 moves a BLOB as a JSON array of numbers: 1.45 MB costs ~90 ms of CPU each way
// (measured, Phase 6), far over the free plan's 10 ms. As hex text it costs ~2 ms.
// D1 caps one value at 2,000,000 bytes, so the hex goes in chunks of 700,000 bytes
// (1,400,000 hex characters) and SQLite joins / splits them.

const CHUNK = 700_000;
const LEGACY_MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

/** SQL expression + hex arguments that write `bytes` as a BLOB: CAST(unhex(?) || unhex(?) AS BLOB). */
export function blobSql(bytes: Uint8Array): { sql: string; args: string[] } {
  const hex = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("hex");
  const args: string[] = [];
  for (let i = 0; i < hex.length || i === 0; i += CHUNK * 2) args.push(hex.slice(i, i + CHUNK * 2));
  return { sql: `CAST(${args.map(() => "unhex(?)").join(" || ")} AS BLOB)`, args };
}

/** The bytes of one photo (by id and owner), read as hex chunks. null when there is no such photo. */
export async function readPhotoBytes(db: D1Database, photoId: string, userId: string): Promise<Uint8Array | null> {
  return (await readPhotosBytes(db, [photoId], userId)).get(photoId) ?? null;
}

/**
 * The bytes of several photos of one owner in ONE query (the export reads a page
 * of 4 at a time, so it spends no more D1 queries than before). A number-array
 * BLOB of 4 photos was ~24 MB of JSON; the same as hex is ~12 MB.
 */
export async function readPhotosBytes(db: D1Database, photoIds: string[], userId: string): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  if (!photoIds.length) return out;
  // Chunks for the largest photo ever allowed (1.5 MB before Phase A), so an older photo still reads whole.
  const parts = Math.ceil(LEGACY_MAX_PHOTO_BYTES / CHUNK);
  // Chunk numbers from a recursive CTE, not a UNION per chunk: D1 refuses a compound
  // SELECT with more than a few terms ("too many terms in compound SELECT").
  const sql = `WITH RECURSIVE c(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM c WHERE i < ${parts - 1})
    SELECT p.id AS id, c.i AS i, hex(substr(p.bytes, c.i * ${CHUNK} + 1, ${CHUNK})) AS h
      FROM photos p, c WHERE p.user_id = ?1 AND p.id IN (${photoIds.map((_, k) => `?${k + 2}`).join(", ")})
     ORDER BY p.id, c.i`;
  const r = await db.prepare(sql).bind(userId, ...photoIds).all<{ id: string; i: number; h: string | null }>();
  const hex = new Map<string, string[]>();
  for (const row of r.results) (hex.get(row.id) ?? hex.set(row.id, []).get(row.id)!).push(row.h ?? "");
  for (const [id, h] of hex) {
    const buf = Buffer.from(h.join(""), "hex");
    out.set(id, new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  }
  return out;
}
