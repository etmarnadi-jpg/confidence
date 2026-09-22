// ULIDs: 48-bit millisecond time + 80 random bits, Crockford base32, 26 chars.
// Pure module (no relative imports) so the unit tests can load it directly.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function ulid(now: number = Date.now()): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const rand = crypto.getRandomValues(new Uint8Array(16));
  let random = "";
  for (let i = 0; i < 16; i++) random += ALPHABET[rand[i]! % 32];
  return time + random;
}

export function nowIso(): string {
  return new Date().toISOString();
}
