import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, hmacHex, safeEqual, randomToken, sha256Hex } from "../../src/lib/crypto.ts";
import { ulid } from "../../src/lib/ids.ts";

test("password hash round-trips and rejects a wrong password", async () => {
  const h = await hashPassword("correct horse battery", 1000);
  assert.match(h, /^pbkdf2-sha256\$1000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.equal(await verifyPassword("correct horse battery", h), true);
  assert.equal(await verifyPassword("wrong horse battery", h), false);
});

test("default password hash uses 100 000 iterations", async () => {
  const h = await hashPassword("x".repeat(12));
  assert.equal(h.split("$")[1], "100000");
  assert.equal(await verifyPassword("x".repeat(12), h), true);
});

test("two hashes of one password differ (random salt)", async () => {
  assert.notEqual(await hashPassword("same", 1000), await hashPassword("same", 1000));
});

test("malformed or oversized stored hashes never verify", async () => {
  assert.equal(await verifyPassword("a", "plain"), false);
  assert.equal(await verifyPassword("a", "pbkdf2-sha256$999999999$00$00"), false);
  assert.equal(await verifyPassword("a", "md5$1$00$00"), false);
});

test("hmacHex is deterministic and keyed", async () => {
  assert.equal(await hmacHex("k", "v"), await hmacHex("k", "v"));
  assert.notEqual(await hmacHex("k", "v"), await hmacHex("k2", "v"));
  // RFC 4231 test case 2
  assert.equal(
    await hmacHex("Jefe", "what do ya want for nothing?"),
    "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
  );
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("safeEqual", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), true);
});

test("randomToken is 43 url-safe chars and unique", () => {
  const a = randomToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, randomToken());
});

test("ulid: 26 Crockford chars, time-ordered, encodes the time", () => {
  const t = Date.UTC(2026, 8, 22, 12, 0, 0);
  const a = ulid(t);
  const b = ulid(t + 1);
  assert.match(a, /^[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.ok(a.slice(0, 10) < b.slice(0, 10));
  const A = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let decoded = 0;
  for (const ch of a.slice(0, 10)) decoded = decoded * 32 + A.indexOf(ch);
  assert.equal(decoded, t);
  assert.notEqual(ulid(t), ulid(t));
});
