// Writes the home-screen icons (design spec §11): the favicon's three rising green
// bars on black, at 192 and 512 px, square corners. Run once: node scripts/icons.mjs
// The favicon is a 32-unit grid: bars at x 7, 14, 21 (4 wide), tops 18, 12, 6, bottom 26.
import { writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";

const BARS = [
  [7, 18],
  [14, 12],
  [21, 6],
];
const GREEN = [0x3c, 0xe0, 0x81];

function png(size) {
  const k = size / 32;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const u = x / k;
      const v = y / k;
      const on = BARS.some(([bx, top]) => u >= bx && u < bx + 4 && v >= top && v < 26);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      if (on) [raw[o], raw[o + 1], raw[o + 2]] = GREEN;
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const s of [192, 512]) {
  writeFileSync(new URL(`../public/icons/icon-${s}.png`, import.meta.url), png(s));
}
