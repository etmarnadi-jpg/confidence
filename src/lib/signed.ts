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
