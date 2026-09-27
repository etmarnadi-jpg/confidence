// Web Push on Web Crypto only, no library, no paid service (§4.14):
//   RFC 8291  message encryption (aes128gcm content coding, RFC 8188)
//   RFC 8292  VAPID: an ES256 JWT that says which server is sending
// Pure module (no relative imports) so the unit tests can load it in Node 22,
// which has the same Web Crypto as Workers.
//
// Keys, in the format the `web-push` npm package uses:
//   VAPID_PUBLIC_KEY  base64url of the 65-byte uncompressed P-256 point
//   VAPID_PRIVATE_KEY base64url of the 32-byte private scalar d
// A subscription's `p256dh` (65-byte point) and `auth` (16 bytes) are base64url too.

const enc = new TextEncoder();

export function b64uDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64uEncode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** A P-256 point as a JWK (x, y), optionally with the private scalar d. */
function pointJwk(pub: Uint8Array, d?: Uint8Array): JsonWebKey {
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("bad P-256 public key");
  const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), ext: true };
  if (d) jwk.d = b64uEncode(d);
  return jwk;
}

/** True when the string is a usable subscription key (65-byte point, 16-byte auth). */
export function validSubscriptionKeys(p256dh: string, auth: string): boolean {
  try {
    const p = b64uDecode(p256dh);
    const a = b64uDecode(auth);
    return p.length === 65 && p[0] === 4 && a.length === 16;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ RFC 8291 encryption

export interface EncryptOptions {
  /** Fixed salt and sender key pair: only for the RFC 8291 test vector. */
  salt?: Uint8Array;
  senderPrivate?: Uint8Array;
  senderPublic?: Uint8Array;
  recordSize?: number;
}

/**
 * Encrypts `plaintext` for one subscription. Returns the whole request body:
 * salt(16) | rs(4) | idlen(1) | sender public key(65) | ciphertext.
 * One record, delimiter 0x02, no padding (payloads here are < 1 kB).
 */
export async function encryptPayload(p256dh: string, authSecret: string, plaintext: Uint8Array, o: EncryptOptions = {}): Promise<Uint8Array> {
  const uaPublic = b64uDecode(p256dh);
  const auth = b64uDecode(authSecret);
  const salt = o.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const rs = o.recordSize ?? 4096;
  if (plaintext.length + 1 + 16 > rs) throw new Error("payload too large for one record");

  let asPrivate: CryptoKey;
  let asPublic: Uint8Array;
  if (o.senderPrivate && o.senderPublic) {
    asPrivate = await crypto.subtle.importKey("jwk", pointJwk(o.senderPublic, o.senderPrivate), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    asPublic = o.senderPublic;
  } else {
    const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    asPrivate = kp.privateKey;
    asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
  }
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, asPrivate, 256));

  // RFC 8291 §3.3–3.4
  const prkKey = await hmac(auth, ecdhSecret);
  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hmac(prkKey, concat(keyInfo, new Uint8Array([1])));
  // RFC 8188 §2.2
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concat(plaintext, new Uint8Array([2]));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, padded));

  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, rs);
  header[20] = asPublic.length;
  return concat(header, asPublic, ct);
}

// ------------------------------------------------------------------ RFC 8292 VAPID

/** The ES256 JWT for one push service origin. `sub` is a mailto: or https: contact. */
export async function vapidJwt(privateKey: string, publicKey: string, aud: string, sub: string, expSeconds: number): Promise<string> {
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64uEncode(enc.encode(JSON.stringify({ aud, exp: expSeconds, sub })));
  const key = await crypto.subtle.importKey("jwk", pointJwk(b64uDecode(publicKey), b64uDecode(privateKey)), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  // Web Crypto's ECDSA signature is already r||s (64 bytes), the JWS form.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`)));
  return `${header}.${claims}.${b64uEncode(sig)}`;
}

/** Checks a `vapid t=<jwt>, k=<key>` header. Used by the test Worker's fake push service. */
export async function verifyVapid(authorization: string, expectedKey: string, expectedAud: string, nowSeconds: number): Promise<{ ok: true; sub: string; exp: number } | { ok: false; reason: string }> {
  const m = /^vapid\s+t=([^,\s]+),\s*k=([A-Za-z0-9_-]+)$/i.exec(authorization.trim());
  if (!m) return { ok: false, reason: "no_vapid_header" };
  const [, jwt, k] = m;
  if (k !== expectedKey) return { ok: false, reason: "wrong_key" };
  const parts = jwt!.split(".");
  if (parts.length !== 3) return { ok: false, reason: "bad_jwt" };
  let head: { alg?: string; typ?: string };
  let claims: { aud?: string; exp?: number; sub?: string };
  try {
    head = JSON.parse(new TextDecoder().decode(b64uDecode(parts[0]!)));
    claims = JSON.parse(new TextDecoder().decode(b64uDecode(parts[1]!)));
  } catch {
    return { ok: false, reason: "bad_jwt" };
  }
  if (head.alg !== "ES256") return { ok: false, reason: "bad_alg" };
  const pub = await crypto.subtle.importKey("raw", b64uDecode(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64uDecode(parts[2]!), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!good) return { ok: false, reason: "bad_signature" };
  if (claims.aud !== expectedAud) return { ok: false, reason: "wrong_aud" };
  if (typeof claims.exp !== "number" || claims.exp <= nowSeconds || claims.exp > nowSeconds + 86_400) return { ok: false, reason: "bad_exp" };
  // The contact must be mailto: or https:, as real push services ask; the one exception is the
  // sink's own origin, so the local copy (http://127.0.0.1:<port>, Release 2), whose VAPID
  // subject is its APP_ORIGIN, can use its own fake push service.
  if (typeof claims.sub !== "string" || !(/^(mailto:|https:)/.test(claims.sub) || claims.sub === expectedAud)) return { ok: false, reason: "bad_sub" };
  return { ok: true, sub: claims.sub, exp: claims.exp };
}

// ------------------------------------------------------------------ one push request

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushRequest {
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Everything needed to POST one message to a push service. */
export async function buildPushRequest(
  sub: PushSubscriptionKeys,
  payload: string,
  vapid: { publicKey: string; privateKey: string; subject: string },
  opts: { ttl?: number; nowSeconds?: number; urgency?: "very-low" | "low" | "normal" | "high" } = {},
): Promise<PushRequest> {
  const url = new URL(sub.endpoint);
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const jwt = await vapidJwt(vapid.privateKey, vapid.publicKey, url.origin, vapid.subject, now + 12 * 3600);
  const body = await encryptPayload(sub.p256dh, sub.auth, enc.encode(payload));
  return {
    url: sub.endpoint,
    headers: {
      authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(opts.ttl ?? 86_400),
      urgency: opts.urgency ?? "normal",
    },
    body,
  };
}

/**
 * Push services this Worker will POST to. Anything else is refused at
 * subscribe time, so a user cannot make the Worker call an arbitrary URL.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function allowedPushEndpoint(endpoint: string, extraOrigin?: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  // `extraOrigin` is the test Worker's own APP_ORIGIN (its fake push service; never set on the
  // live Worker, notify.ts testPushOrigin). Matched exactly, scheme and port included, so the
  // local copy on the Spark (http://127.0.0.1:<port>, Release 2) can use its own sink too.
  if (extraOrigin && u.origin === extraOrigin) return true;
  if (u.protocol !== "https:" || u.port) return false;
  return PUSH_HOSTS.some((re) => re.test(u.hostname));
}
