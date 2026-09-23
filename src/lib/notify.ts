// The notifications path (§4.14): Web Push to every working subscription of the
// user; if there is none, or every one has failed 3 times, or all fail now →
// email through Resend. Every send is logged in `notifications`.
import type { Env } from "../env";
import { sendEmail } from "./email";
import { nowIso, ulid } from "./ids";
import { allowedPushEndpoint, buildPushRequest } from "./push";

export type NotifyKind = "morning" | "evening" | "streak_risk" | "plan_ready" | "challenge" | "friend" | "test";

export const MAX_PUSH_FAILURES = 3;

export interface SubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failed_count: number;
}

export interface Target {
  user_id: string | null;
  email: string | null;
  subs: SubRow[];
}

export interface Message {
  kind: NotifyKind;
  title: string;
  body: string;
  /** Where the app should open. */
  path?: string;
}

export interface DeliverResult {
  channel: "push" | "email" | null;
  ok: boolean;
  error: string | null;
  /** Resend's own error text (admin test route only; never logged). */
  error_detail?: string;
  provider_id: string | null;
  push: { endpoint_host: string; status: number | null; ok: boolean }[];
}

/** Origin the test Worker's fake push service lives on (test Worker only). */
export function testPushOrigin(env: Env): string | undefined {
  return env.TEST_MAGIC_BYPASS ? env.APP_ORIGIN : undefined;
}

export function pushConfigured(env: Env): boolean {
  return !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

async function pushOne(env: Env, sub: SubRow, payload: string): Promise<{ status: number | null; ok: boolean; gone: boolean }> {
  if (!pushConfigured(env) || !allowedPushEndpoint(sub.endpoint, testPushOrigin(env))) return { status: null, ok: false, gone: false };
  try {
    const req = await buildPushRequest(sub, payload, {
      publicKey: env.VAPID_PUBLIC_KEY!,
      privateKey: env.VAPID_PRIVATE_KEY!,
      subject: env.APP_ORIGIN,
    });
    const res = await fetch(req.url, { method: "POST", headers: req.headers, body: req.body, signal: AbortSignal.timeout(10_000) });
    await res.body?.cancel().catch(() => undefined);
    return { status: res.status, ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410 };
  } catch {
    return { status: null, ok: false, gone: false };
  }
}

/**
 * Sends one message. Push first; a push service answering 404/410 means the
 * subscription is dead (removed); any other failure adds 1 to failed_count
 * (a success sets it back to 0). Email when no push got through.
 */
export async function deliver(env: Env, t: Target, m: Message): Promise<DeliverResult> {
  const out: DeliverResult = { channel: null, ok: false, error: null, provider_id: null, push: [] };
  // R17: `path` is a front-end route the service worker opens (/app, /app/you/friends, /app/you/challenges).
  const payload = JSON.stringify({ title: m.title, body: m.body, kind: m.kind, path: m.path ?? "/app", url: `${env.APP_ORIGIN}${m.path ?? "/app"}` });
  const usable = t.subs.filter((s) => s.failed_count < MAX_PUSH_FAILURES);
  const updates: D1PreparedStatement[] = [];
  const now = nowIso();
  for (const s of usable) {
    const r = await pushOne(env, s, payload);
    out.push.push({ endpoint_host: new URL(s.endpoint).host, status: r.status, ok: r.ok });
    if (r.ok) {
      if (s.failed_count > 0) updates.push(env.DB.prepare("UPDATE push_subscriptions SET failed_count = 0, updated_at = ? WHERE id = ?").bind(now, s.id));
    } else if (r.gone) {
      updates.push(env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(s.id));
    } else {
      updates.push(env.DB.prepare("UPDATE push_subscriptions SET failed_count = failed_count + 1, updated_at = ? WHERE id = ?").bind(now, s.id));
    }
  }
  if (updates.length) await env.DB.batch(updates);

  if (out.push.some((p) => p.ok)) {
    out.channel = "push";
    out.ok = true;
    return out;
  }
  const pushNote = usable.length ? "push_failed" : t.subs.length ? "push_disabled_after_failures" : "no_subscription";
  if (!t.email) {
    out.error = `${pushNote}; no_email`;
    return out;
  }
  const mail = await sendEmail(env, t.email, m.title, `${m.body}\n\nOpen Confidence: ${env.APP_ORIGIN}${m.path ?? "/app"}\n\nTo stop these, turn notifications off in your profile.`);
  out.channel = "email";
  if (mail.ok) {
    out.ok = true;
    out.provider_id = mail.id ?? null;
    out.error = pushNote === "no_subscription" ? null : pushNote;
  } else {
    out.error = `${pushNote}; ${mail.error}`;
    out.error_detail = mail.detail;
  }
  return out;
}

/** One statement that writes the outcome onto a claimed notifications row. */
export function recordOutcome(env: Env, notificationId: string, r: DeliverResult): D1PreparedStatement {
  const now = nowIso();
  return env.DB.prepare(
    "UPDATE notifications SET sent_at = ?, channel = ?, error = ?, provider_id = ?, updated_at = ? WHERE id = ?",
  ).bind(r.ok ? now : null, r.channel, r.error, r.provider_id, now, notificationId);
}

export async function loadSubs(env: Env, userIds: string[]): Promise<Map<string, SubRow[]>> {
  const map = new Map<string, SubRow[]>();
  if (!userIds.length) return map;
  const r = await env.DB.prepare(
    `SELECT id, user_id, endpoint, p256dh, auth, failed_count FROM push_subscriptions
      WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY created_at`,
  )
    .bind(JSON.stringify(userIds))
    .all<SubRow>();
  for (const s of r.results) {
    const list = map.get(s.user_id) ?? [];
    list.push(s);
    map.set(s.user_id, list);
  }
  return map;
}

/**
 * An event notification (friend request, challenge, push test): sent now, to
 * one user, unless they muted notifications. Logged whatever happens.
 */
export async function notifyUser(env: Env, userId: string, m: Message, opts: { ignoreMute?: boolean } = {}): Promise<DeliverResult | null> {
  const u = await env.DB.prepare(
    `SELECT u.email, COALESCE(p.muted, 0) AS muted FROM users u LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id = ? AND u.deleted_at IS NULL`,
  )
    .bind(userId)
    .first<{ email: string; muted: number }>();
  if (!u || (u.muted === 1 && !opts.ignoreMute)) return null;
  const subs = (await loadSubs(env, [userId])).get(userId) ?? [];
  const r = await deliver(env, { user_id: userId, email: u.email, subs }, m);
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO notifications (id, user_id, kind, scheduled_for, sent_at, channel, error, body, provider_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, kind, scheduled_for) DO NOTHING`,
  )
    .bind(ulid(), userId, m.kind, `${now}#${ulid().slice(-6)}`, r.ok ? now : null, r.channel, r.error, m.body, r.provider_id, now, now)
    .run();
  return r;
}

/** Runs `p` after the response when the runtime allows it (Hono context), else awaits it. */
export async function inBackground(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }, p: Promise<unknown>): Promise<void> {
  const safe = p.catch((err) => console.log(JSON.stringify({ notify_error: String(err instanceof Error ? err.message : err) })));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    await safe;
  }
}
