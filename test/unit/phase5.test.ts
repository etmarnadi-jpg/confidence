// Phase 5 unit tests: Web Push encryption against the RFC 8291 test vector and
// an independent node:crypto decryptor, the VAPID JWT (RFC 8292), the push
// endpoint allow-list, and the hourly cron's rules (§4.14, §4.12, §6.2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedPushEndpoint, b64uDecode, b64uEncode, buildPushRequest, encryptPayload, validSubscriptionKeys, vapidJwt, verifyVapid } from "../../src/lib/push.ts";
import { atLocalMidnight, challengeWinner, dueThisHour, eveningText, hourOf, lastFinishedWeekStart, localHour, morningText } from "../../src/lib/schedule.ts";
import { checkVapid, decryptPush, newBrowserKeys } from "../push-client.ts";
import { generateKeyPairSync } from "node:crypto";

test("push: RFC 8291 Appendix A test vector, byte for byte", async () => {
  const body = await encryptPayload(
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "BTBZMqHH6r4Tts7J_aSIgg",
    new TextEncoder().encode("When I grow up, I want to be a watermelon"),
    {
      salt: b64uDecode("DGv6ra1nlYgDCS1FRnbzlw"),
      senderPrivate: b64uDecode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
      senderPublic: b64uDecode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"),
    },
  );
  assert.equal(
    b64uEncode(body),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

function vapidPair() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const j = privateKey.export({ format: "jwk" }) as { d: string; x: string; y: string };
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(j.x, "base64url"), Buffer.from(j.y, "base64url")]).toString("base64url");
  return { privateKey: j.d, publicKey: pub };
}

test("push: a message with random keys decrypts in node:crypto to the same text (unicode too)", async () => {
  const b = newBrowserKeys();
  assert.ok(validSubscriptionKeys(b.p256dh, b.auth));
  for (const text of ["Your plan is ready: 5 tasks", JSON.stringify({ title: "Confidence", body: "Evening review: 2 left — ✓ ünïcode" })]) {
    const body = await encryptPayload(b.p256dh, b.auth, new TextEncoder().encode(text));
    assert.equal(decryptPush(Buffer.from(body), b), text);
  }
  assert.equal(validSubscriptionKeys(b.p256dh.slice(0, 40), b.auth), false);
  assert.equal(validSubscriptionKeys(b.p256dh, "AAAA"), false);
});

test("push: VAPID JWT is ES256, verified by node:crypto and by the Worker's own check; tampering fails", async () => {
  const v = vapidPair();
  const now = Math.floor(Date.now() / 1000);
  const jwt = await vapidJwt(v.privateKey, v.publicKey, "https://fcm.googleapis.com", "https://confidence.example", now + 3600);
  const header = `vapid t=${jwt}, k=${v.publicKey}`;
  const claims = checkVapid(header, v.publicKey, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "https://confidence.example");
  assert.deepEqual(await verifyVapid(header, v.publicKey, "https://fcm.googleapis.com", now), { ok: true, sub: "https://confidence.example", exp: now + 3600 });
  assert.equal((await verifyVapid(header, v.publicKey, "https://other.example", now)).ok, false);
  const other = vapidPair();
  assert.deepEqual(await verifyVapid(header, other.publicKey, "https://fcm.googleapis.com", now), { ok: false, reason: "wrong_key" });
  const [h, c, s] = jwt.split(".");
  const forged = `${h}.${Buffer.from(JSON.stringify({ aud: "https://fcm.googleapis.com", exp: now + 999, sub: "https://x.example" })).toString("base64url")}.${s}`;
  assert.deepEqual(await verifyVapid(`vapid t=${forged}, k=${v.publicKey}`, v.publicKey, "https://fcm.googleapis.com", now), { ok: false, reason: "bad_signature" });
  assert.throws(() => checkVapid(`vapid t=${forged}, k=${v.publicKey}`, v.publicKey, "https://fcm.googleapis.com"));
  void c;
  // Release 2: an http contact passes only when it is the sink's own origin (the local copy).
  const local = "http://127.0.0.1:8799";
  const jl = await vapidJwt(v.privateKey, v.publicKey, local, local, now + 3600);
  assert.deepEqual(await verifyVapid(`vapid t=${jl}, k=${v.publicKey}`, v.publicKey, local, now), { ok: true, sub: local, exp: now + 3600 });
  const jh = await vapidJwt(v.privateKey, v.publicKey, "https://fcm.googleapis.com", "http://confidence.example", now + 3600);
  assert.deepEqual(await verifyVapid(`vapid t=${jh}, k=${v.publicKey}`, v.publicKey, "https://fcm.googleapis.com", now), { ok: false, reason: "bad_sub" });
});

test("push: buildPushRequest has the RFC 8030/8291/8292 headers and aud = the endpoint's origin", async () => {
  const v = vapidPair();
  const b = newBrowserKeys();
  const req = await buildPushRequest({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b.p256dh, auth: b.auth }, "hello", { ...v, subject: "https://confidence.example" });
  assert.equal(req.headers["content-encoding"], "aes128gcm");
  assert.equal(req.headers.ttl, "86400");
  assert.equal(checkVapid(req.headers.authorization!, v.publicKey, "https://fcm.googleapis.com").aud, "https://fcm.googleapis.com");
  assert.equal(decryptPush(Buffer.from(req.body), b), "hello");
});

test("push: only real push services (and the test Worker's own sink) may be subscribed", () => {
  assert.ok(allowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x"));
  assert.ok(allowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"));
  assert.ok(allowedPushEndpoint("https://web.push.apple.com/abc"));
  assert.ok(allowedPushEndpoint("https://wns2-by3p.notify.windows.com/w/?token=x"));
  assert.equal(allowedPushEndpoint("http://fcm.googleapis.com/x"), false, "not https");
  assert.equal(allowedPushEndpoint("https://evil.example/fcm.googleapis.com"), false);
  assert.equal(allowedPushEndpoint("https://fcm.googleapis.com.evil.example/x"), false);
  assert.equal(allowedPushEndpoint("https://127.0.0.1/x"), false);
  assert.equal(allowedPushEndpoint("https://t.workers.dev/api/test/push-sink/x"), false);
  assert.ok(allowedPushEndpoint("https://t.workers.dev/api/test/push-sink/x", "https://t.workers.dev"));
  // Release 2: the local copy's own sink (its APP_ORIGIN, exact match only).
  assert.ok(allowedPushEndpoint("http://127.0.0.1:8799/api/test/push-sink/x", "http://127.0.0.1:8799"));
  assert.equal(allowedPushEndpoint("http://127.0.0.1:8799/api/test/push-sink/x"), false, "no test origin: http refused");
  assert.equal(allowedPushEndpoint("http://127.0.0.1:8798/x", "http://127.0.0.1:8799"), false, "another port");
  assert.equal(allowedPushEndpoint("https://fcm.googleapis.com:8443/x", "http://127.0.0.1:8799"), false, "a port on a push host");
  assert.equal(allowedPushEndpoint("http://u:p@127.0.0.1:8799/x", "http://127.0.0.1:8799"), false, "user info");
});

test("hourly: who is due this hour (local time, muted, streak-risk hour)", () => {
  const now = new Date("2026-09-22T14:10:00Z"); // 07:10 in Los Angeles (PDT), 20:10 in UTC+6
  assert.equal(localHour("America/Los_Angeles", now), 7);
  assert.equal(hourOf("07:30"), 7);
  assert.equal(hourOf("7:30"), null);
  const due = dueThisHour(
    [
      { id: "a", timezone: "America/Los_Angeles", notify_morning: "07:30", notify_evening: "20:00", muted: 0 },
      { id: "m", timezone: "America/Los_Angeles", notify_morning: "07:30", notify_evening: "20:00", muted: 1 },
      { id: "b", timezone: "Etc/GMT-6", notify_morning: "07:30", notify_evening: "20:00", muted: 0 },
      { id: "c", timezone: "Europe/London", notify_morning: "07:30", notify_evening: "21:00", muted: 0 },
    ],
    now,
  );
  assert.deepEqual(due, [
    { user_id: "a", date: "2026-09-22", hour: 7, kinds: ["morning"] },
    { user_id: "b", date: "2026-09-22", hour: 20, kinds: ["evening", "streak_risk"] },
  ]);
  assert.deepEqual(atLocalMidnight([{ id: "x", timezone: "Etc/GMT-10", notify_morning: null, notify_evening: null, muted: 0 }], now), [{ user_id: "x", yesterday: "2026-09-22" }]);
  assert.equal(morningText(5), "Your plan is ready: 5 tasks");
  assert.equal(eveningText(2, 5), "Evening review: 2 left");
});

test("challenges: a week is settled after Monday 14:00 UTC; the higher count wins, ties have no winner", () => {
  assert.equal(lastFinishedWeekStart(new Date("2026-09-28T13:59:00Z")), "2026-09-20", "the week of 21 Sep is not over in UTC-12 yet");
  assert.equal(lastFinishedWeekStart(new Date("2026-09-28T14:00:00Z")), "2026-09-21");
  assert.equal(challengeWinner("c", "o", 3, 1), "c");
  assert.equal(challengeWinner("c", "o", 1, 4), "o");
  assert.equal(challengeWinner("c", "o", 2, 2), null);
  assert.equal(challengeWinner("c", "o", 0, 0), null);
});
