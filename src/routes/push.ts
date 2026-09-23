// §4.14 Push subscriptions, plus (TEST WORKER ONLY) a fake push service that
// checks the VAPID JWT and keeps the encrypted body so the suite can decrypt
// it with the keys it made. On the live Worker the fake service does not exist.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { body } from "../lib/validate";
import { allowedPushEndpoint, validSubscriptionKeys, verifyVapid } from "../lib/push";
import { loadSubs, notifyUser, pushConfigured, testPushOrigin } from "../lib/notify";
import { safeEqual } from "../lib/crypto";

export const push = new Hono<AppEnv>();
gate(push, "/api/push");

push.get("/api/push/vapid-public-key", (c) => {
  if (!c.env.VAPID_PUBLIC_KEY) return fail(c, "server_error", "Push is not set up on this server.");
  return c.json({ public_key: c.env.VAPID_PUBLIC_KEY });
});

const b64u = z.string().min(16).max(200).regex(/^[A-Za-z0-9_-]+=*$/, "base64url");
const subscribeBody = z
  .object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: b64u, auth: b64u }).strict(),
    expirationTime: z.number().nullable().optional(), // browsers include it in PushSubscription.toJSON()
  })
  .strict();

// POST /api/push/subscribe { endpoint, keys: { p256dh, auth } } — upsert by endpoint
push.post("/api/push/subscribe", async (c) => {
  const input = await body(c, subscribeBody);
  if (!allowedPushEndpoint(input.endpoint, testPushOrigin(c.env))) {
    return fail(c, "validation_failed", "That is not a browser push service address.", { fields: ["endpoint"] });
  }
  if (!validSubscriptionKeys(input.keys.p256dh, input.keys.auth)) {
    return fail(c, "validation_failed", "The subscription keys are not valid.", { fields: ["keys"] });
  }
  const now = nowIso();
  const r = await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, failed_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
       user_agent = excluded.user_agent, failed_count = 0, updated_at = excluded.updated_at
     RETURNING id, created_at`,
  )
    .bind(ulid(), c.get("userId"), input.endpoint, input.keys.p256dh, input.keys.auth, (c.req.header("user-agent") ?? "").slice(0, 200) || null, now, now)
    .first<{ id: string; created_at: string }>();
  return c.json({ subscribed: true, id: r?.id }, 201);
});

// DELETE /api/push/subscribe { endpoint }
push.delete("/api/push/subscribe", async (c) => {
  const input = await body(c, z.object({ endpoint: z.string().url().max(1000) }).strict());
  const r = await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").bind(input.endpoint, c.get("userId")).run();
  if ((r.meta.changes ?? 0) === 0) return fail(c, "not_found", "No such subscription.");
  return c.json({ unsubscribed: true });
});

// POST /api/push/test → sends one (push, or email if no push works). 3 per 10 minutes.
push.post("/api/push/test", async (c) => {
  const env = c.env;
  const me = c.get("userId");
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'test' AND created_at > ?",
  )
    .bind(me, new Date(Date.now() - 600_000).toISOString())
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= 3) return fail(c, "limit_reached", "Three test messages in ten minutes is the limit.", { retry_after_seconds: 600 });
  const subs = (await loadSubs(env, [me])).get(me) ?? [];
  const r = await notifyUser(env, me, { kind: "test", title: "Confidence", body: "Test notification: it works.", path: "/app" }, { ignoreMute: true });
  if (!r) return fail(c, "not_found", "No such user.");
  return c.json({
    sent: r.ok,
    channel: r.channel,
    error: r.error,
    subscriptions: subs.length,
    push: r.push,
    push_configured: pushConfigured(env),
  });
});

// ------------------------------------------------------------------ TEST WORKER ONLY: fake push service

/** The fake push service exists only where TEST_MAGIC_BYPASS is set (the test Worker). */
const sinkEnabled = (env: AppEnv["Bindings"]) => !!env.TEST_MAGIC_BYPASS;
const sinkId = z.string().regex(/^[A-Za-z0-9_-]{8,80}$/);

// POST /api/test/push-sink/:id — acts like FCM/Mozilla: checks VAPID, keeps the body.
// ids starting "gone-" answer 410 (dead subscription), "fail-" answer 500.
push.post("/api/test/push-sink/:id", async (c) => {
  if (!sinkEnabled(c.env)) return fail(c, "not_found", "No such route.");
  const id = sinkId.safeParse(c.req.param("id"));
  if (!id.success) return fail(c, "not_found", "No such route.");
  const auth = c.req.header("authorization") ?? "";
  const v = await verifyVapid(auth, c.env.VAPID_PUBLIC_KEY ?? "", new URL(c.req.url).origin, Math.floor(Date.now() / 1000));
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const headers = {
    authorization: auth,
    "content-encoding": c.req.header("content-encoding") ?? null,
    ttl: c.req.header("ttl") ?? null,
    urgency: c.req.header("urgency") ?? null,
    "content-type": c.req.header("content-type") ?? null,
  };
  const status = !v.ok ? 401 : id.data.startsWith("gone-") ? 410 : id.data.startsWith("fail-") ? 500 : 201;
  await c.env.DB.prepare(
    "INSERT INTO test_push_inbox (id, sink_id, status, vapid, headers, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(ulid(), id.data, status, v.ok ? "ok" : v.reason, JSON.stringify(headers), bytes, nowIso())
    .run();
  return c.body(null, status as 201);
});

// GET /api/test/push-sink/:id — what arrived (test bypass header required)
push.get("/api/test/push-sink/:id", async (c) => {
  if (!sinkEnabled(c.env)) return fail(c, "not_found", "No such route.");
  const bypass = c.req.header("x-test-bypass") ?? "";
  if (!safeEqual(bypass, c.env.TEST_MAGIC_BYPASS ?? "")) return fail(c, "forbidden", "Test only.");
  const id = sinkId.safeParse(c.req.param("id"));
  if (!id.success) return fail(c, "not_found", "No such route.");
  const r = await c.env.DB.prepare("SELECT status, vapid, headers, body, created_at FROM test_push_inbox WHERE sink_id = ? ORDER BY created_at")
    .bind(id.data)
    .all<{ status: number; vapid: string; headers: string; body: ArrayBuffer | number[]; created_at: string }>();
  return c.json({
    items: r.results.map((x) => {
      const b = x.body instanceof ArrayBuffer ? new Uint8Array(x.body) : Uint8Array.from(x.body as number[]);
      let s = "";
      for (const ch of b) s += String.fromCharCode(ch);
      return { status: x.status, vapid: x.vapid, headers: JSON.parse(x.headers), body_b64: btoa(s), created_at: x.created_at };
    }),
  });
});
