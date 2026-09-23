// "Share as image" (FULL-BUILD-SPEC §3, design spec 6.26): the result is drawn on a
// canvas in the app's own look (black, one --t1 tile, the three fonts, one green)
// and turned into a PNG. navigator.share with the file where the browser can share
// files, else a download. Nothing is sent anywhere by the app.

export type ShareCard = {
  /** Mono label on top, e.g. "PHYSIQUE SCAN · WED 23 SEP". */
  label: string;
  /** The big number, e.g. "7" or "540". */
  big: string;
  /** Beside it in mono, e.g. "/ 10" or "KCAL". */
  unit?: string;
  /** Up to about eight short lines under it. */
  lines: string[];
  /** File name without extension. */
  name: string;
};

const W = 1080;
const H = 1350;

function token(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

/** Splits `text` into lines that fit `max` pixels in the current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export async function drawCard(card: ShareCard): Promise<Blob> {
  try {
    await Promise.all([
      document.fonts.load("700 200px 'Barlow Condensed'"),
      document.fonts.load("500 28px 'IBM Plex Mono'"),
      document.fonts.load("400 34px 'Barlow'"),
    ]);
  } catch {
    /* the system fonts will do */
  }
  const bg = token("--bg", "#000");
  const t1 = token("--t1", "#0c0d0c");
  const text = token("--text", "#f3f3f1");
  const muted = token("--muted", "#8b8b86");
  const faint = token("--faint", "#555550");
  const acc = token("--acc", "#3CE081");
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // One tile with the 6px-radius look, 56px from the edges.
  const x = 56;
  const y = 150;
  ctx.fillStyle = t1;
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, W - 2 * x, H - y - 56, 6);
    ctx.fill();
  } else ctx.fillRect(x, y, W - 2 * x, H - y - 56);
  // Wordmark.
  ctx.fillStyle = text;
  ctx.font = "700 44px 'Barlow Condensed', sans-serif";
  ctx.textBaseline = "alphabetic";
  const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  spaced.letterSpacing = "6px";
  const mark = "CONFIDENCE";
  ctx.fillText(mark, x, 96);
  const mw = ctx.measureText(mark).width;
  spaced.letterSpacing = "0px";
  ctx.fillStyle = acc;
  ctx.fillRect(x + mw + 14, 70, 18, 18);
  // Label.
  const pad = x + 56;
  let at = y + 90;
  ctx.fillStyle = muted;
  ctx.font = "500 28px 'IBM Plex Mono', monospace";
  ctx.fillText(card.label.toUpperCase(), pad, at);
  // The number and its unit.
  at += 230;
  ctx.fillStyle = text;
  ctx.font = "700 260px 'Barlow Condensed', sans-serif";
  ctx.fillText(card.big, pad - 6, at);
  if (card.unit) {
    const bw = ctx.measureText(card.big).width;
    ctx.fillStyle = muted;
    ctx.font = "500 36px 'IBM Plex Mono', monospace";
    ctx.fillText(card.unit.toUpperCase(), pad + bw + 18, at - 20);
  }
  // The lines.
  at += 90;
  ctx.fillStyle = text;
  ctx.font = "400 36px 'Barlow', sans-serif";
  const max = W - 2 * pad;
  for (const l of card.lines) {
    for (const part of wrap(ctx, l, max)) {
      if (at > H - 200) break;
      ctx.fillText(part, pad, at);
      at += 50;
    }
    at += 14;
  }
  // Footer.
  ctx.fillStyle = faint;
  ctx.font = "500 26px 'IBM Plex Mono', monospace";
  ctx.fillText("NOT MEDICAL ADVICE. AI GUESS.", pad, H - 56 - 56);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/png"));
}

/** Draws the card and shares or downloads it. Resolves with what happened. */
export async function shareCard(card: ShareCard): Promise<"shared" | "saved" | "cancelled"> {
  const blob = await drawCard(card);
  const file = new File([blob], `${card.name}.png`, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (typeof nav.share === "function" && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "Confidence" });
      return "shared";
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "saved";
}
