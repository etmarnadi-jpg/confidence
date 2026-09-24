// Avatars (FULL-BUILD-SPEC §1.6): the picked photo is centre-cropped to a square,
// drawn at 256 × 256 and encoded as JPEG quality 0.8 (about 20–40 KB; the server
// refuses over 200 KB, R10), then sent as base64 to PUT /api/profile/avatar.
export const AVATAR_SIDE = 256;
export const AVATAR_QUALITY = 0.8;
const CAP = 200 * 1024;

/** The centred square to cut from a w × h picture. */
export function cropBox(w: number, h: number): { sx: number; sy: number; side: number } {
  const side = Math.min(w, h);
  return { sx: Math.floor((w - side) / 2), sy: Math.floor((h - side) / 2), side };
}

function toBlob(c: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", q));
}

function toBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      res(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

/** The picked photo as a 256 × 256 JPEG in base64, plus a local preview URL. */
export async function avatarPhoto(file: Blob): Promise<{ base64: string; bytes: number; preview: string }> {
  let src: CanvasImageSource & { width: number; height: number };
  if (typeof createImageBitmap === "function") {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } else {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      src = img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const { sx, sy, side } = cropBox(src.width, src.height);
  const c = document.createElement("canvas");
  c.width = AVATAR_SIDE;
  c.height = AVATAR_SIDE;
  c.getContext("2d")!.drawImage(src, sx, sy, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE);
  if ("close" in src && typeof src.close === "function") src.close();
  let q = AVATAR_QUALITY;
  let blob = await toBlob(c, q);
  while (blob.size > CAP && q > 0.4) {
    q = Math.round((q - 0.15) * 100) / 100;
    blob = await toBlob(c, q);
  }
  return { base64: await toBase64(blob), bytes: blob.size, preview: URL.createObjectURL(blob) };
}
