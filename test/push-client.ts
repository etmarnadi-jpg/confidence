// The browser's side of Web Push, written with node:crypto only (NOT the
// Worker's src/lib/push.ts), so the suite checks the Worker against an
// independent implementation of RFC 8291 (decrypt) and RFC 8292 (VAPID JWT).
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify } from "node:crypto";

const hmac = (key: Buffer, data: Buffer) => createHmac("sha256", key).update(data).digest();

export interface FakeBrowser {
  p256dh: string;
  auth: string;
  privateKey: Buffer;
  publicKey: Buffer;
  authSecret: Buffer;
}

/** A subscription's keys, as a browser would make them. */
export function newBrowserKeys(): FakeBrowser {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const authSecret = randomBytes(16);
  return {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: authSecret.toString("base64url"),
    privateKey: ecdh.getPrivateKey(),
    publicKey: ecdh.getPublicKey(),
    authSecret,
  };
}

/** RFC 8291 + RFC 8188 (aes128gcm), one record. Returns the plaintext. */
export function decryptPush(body: Buffer, b: { privateKey: Buffer; publicKey: Buffer; authSecret: Buffer }): string {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20]!;
  const asPublic = body.subarray(21, 21 + idlen);
  const ct = body.subarray(21 + idlen);
  if (idlen !== 65 || ct.length > rs) throw new Error(`bad header idlen=${idlen} rs=${rs}`);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(b.privateKey);
  const secret = ecdh.computeSecret(asPublic);
  const prkKey = hmac(b.authSecret, secret);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from("WebPush: info\0"), b.publicKey, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0"), Buffer.from([1])])).subarray(0, 12);
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  // Strip padding: the last non-zero byte must be the 0x02 last-record delimiter.
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  if (plain[end] !== 2) throw new Error("no last-record delimiter");
  return plain.subarray(0, end).toString("utf8");
}

/** RFC 8292: checks `vapid t=<jwt>, k=<key>`. Returns the claims, or throws. */
export function checkVapid(authorization: string, expectedKey: string, expectedAud: string): { aud: string; exp: number; sub: string } {
  const m = /^vapid t=([^,\s]+), k=([A-Za-z0-9_-]+)$/.exec(authorization);
  if (!m) throw new Error("no vapid header");
  const [, jwt, k] = m;
  if (k !== expectedKey) throw new Error("k is not the server's VAPID public key");
  const [h, c, s] = jwt!.split(".");
  const head = JSON.parse(Buffer.from(h!, "base64url").toString());
  const claims = JSON.parse(Buffer.from(c!, "base64url").toString());
  if (head.alg !== "ES256") throw new Error("alg");
  const pub = Buffer.from(k!, "base64url");
  const key = createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
  const ok = verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url"));
  if (!ok) throw new Error("bad signature");
  if (claims.aud !== expectedAud) throw new Error(`aud ${claims.aud}`);
  const now = Math.floor(Date.now() / 1000);
  if (!(claims.exp > now && claims.exp <= now + 86_400)) throw new Error("exp");
  return claims;
}
