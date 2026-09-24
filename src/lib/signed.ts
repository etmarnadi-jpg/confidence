// Short-lived signed links for progress photos (§4.9 "signed URLs, 1 h"). There
// is no R2, so the link points at a Worker route that checks an HMAC made with
// SESSION_SECRET over the photo id and the expiry. Pure module (only crypto.ts).
import { hmacHex, safeEqual } from "./crypto.ts";

export const LINK_TTL_S = 3600;
export const SIGNED_PHOTO_PATH = "/api/signed/progress-photos";

const payload = (id: string, exp: number) => `progress-photo:${id}:${exp}`;

export async function signPhotoLink(secret: string, id: string, nowMs: number = Date.now()): Promise<{ url: string; exp: number; expires_at: string }> {
  const exp = Math.floor(nowMs / 1000) + LINK_TTL_S;
  const sig = await hmacHex(secret, payload(id, exp));
  return { url: `${SIGNED_PHOTO_PATH}/${id}?exp=${exp}&sig=${sig}`, exp, expires_at: new Date(exp * 1000).toISOString() };
}

/** "ok", "expired" (right signature, too late) or "bad" (wrong or missing signature). */
export async function checkPhotoLink(secret: string, id: string, exp: string | undefined, sig: string | undefined, nowMs: number = Date.now()): Promise<"ok" | "expired" | "bad"> {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig)) return "bad";
  const want = await hmacHex(secret, payload(id, Number(exp)));
  if (!safeEqual(want, sig)) return "bad";
  return Number(exp) * 1000 < nowMs ? "expired" : "ok";
}

// ---------------------------------------------------------------- owner dashboard cookie (8.37)
// `adm` = "<expiry>.<hmac>": HMAC-SHA256 with SESSION_SECRET over "adm:" + expiry
// (unix seconds), 12 hours. Nothing about it is stored in D1.

export const ADM_COOKIE = "adm";
export const ADM_TTL_S = 12 * 3600;

export async function signAdm(secret: string, nowMs: number = Date.now()): Promise<{ value: string; exp: number }> {
  const exp = Math.floor(nowMs / 1000) + ADM_TTL_S;
  return { value: `${exp}.${await hmacHex(secret, `adm:${exp}`)}`, exp };
}

/** "ok", "expired" (right signature, too late) or "bad" (missing, malformed or wrong signature). */
export async function checkAdm(secret: string, value: string | undefined, nowMs: number = Date.now()): Promise<"ok" | "expired" | "bad"> {
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(value ?? "");
  if (!m) return "bad";
  const want = await hmacHex(secret, `adm:${m[1]}`);
  if (!safeEqual(want, m[2]!)) return "bad";
  return Number(m[1]) * 1000 <= nowMs ? "expired" : "ok";
}
