// Photos are sent only when the user picked one (FULL-BUILD-SPEC §1.6): the
// client scales the photo to at most 1024 px on its long side and encodes it as
// JPEG quality 0.75 (about 100–300 KB; the server refuses over 400 KB), then
// sends it as base64. If a very detailed photo still comes out over the cap, the
// quality steps down until it fits.
export const MAX_SIDE = 1024;
export const QUALITY = 0.75;
const CAP = 400 * 1024;

/** The size to draw at: the long side at most `max`, never enlarged. */
export function fitSize(w: number, h: number, max: number = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

async function draw(file: Blob): Promise<HTMLCanvasElement> {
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
  const { w, h } = fitSize(src.width, src.height);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(src, 0, 0, w, h);
  if ("close" in src && typeof src.close === "function") src.close();
  return c;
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

/** The picked photo as base64 JPEG (≤ 1024 px, q 0.75) plus a local preview URL. */
export async function resizePhoto(file: Blob): Promise<{ base64: string; bytes: number; preview: string }> {
  const c = await draw(file);
  let q = QUALITY;
  let blob = await toBlob(c, q);
  while (blob.size > CAP && q > 0.4) {
    q = Math.round((q - 0.15) * 100) / 100;
    blob = await toBlob(c, q);
  }
  return { base64: await toBase64(blob), bytes: blob.size, preview: URL.createObjectURL(blob) };
}
