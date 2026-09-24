// Push notifications in the browser (FULL-BUILD-SPEC §1.9, API.md §4.14).
// - Offered only where it can work: a browser with a service worker and
//   `PushManager` (on iOS that means the home-screen app). Elsewhere Settings shows
//   "Add this site to your home screen first, then turn on notifications here."
// - `turnOnPush` runs inside the tap handler: it asks for permission first, then
//   subscribes with the server's VAPID key (read before the tap, so nothing is
//   awaited on the network before the permission prompt), then sends the
//   subscription to POST /api/push/subscribe.
// - The service worker (src/sw.js) shows each push and opens its `path` on a tap.
import { ApiFailure, api } from "../api.ts";

export type PushState = "unsupported" | "blocked" | "off" | "on";

type Nav = { serviceWorker?: ServiceWorkerContainer };

export function pushSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return "serviceWorker" in (navigator as Nav) && "PushManager" in window && "Notification" in window;
}

/** "BPx..." (base64url) → the bytes PushManager.subscribe wants. */
export function keyBytes(b64u: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob((b64u + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error("service worker not ready")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        res(v);
      },
      (e) => {
        clearTimeout(t);
        rej(e);
      },
    );
  });
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const sw = navigator.serviceWorker;
  const reg = (await sw.getRegistration()) ?? (await sw.register("/sw.js", { scope: "/" }));
  if (reg.active) return reg;
  return timeout(sw.ready, 10_000);
}

/** This browser's subscription, if any. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager?.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

/** What Settings shows for this browser. */
export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if ((await permission()) === "denied") return "blocked";
  return (await currentSubscription()) ? "on" : "off";
}

/** The notification permission. The Permissions API first: some browsers (headless
 *  Chromium among them) report Notification.permission as "denied" while it is not. */
async function permission(): Promise<string> {
  try {
    const q = await navigator.permissions?.query({ name: "notifications" as PermissionName });
    if (q) return q.state === "prompt" ? "default" : q.state;
  } catch {
    /* no Permissions API: fall back */
  }
  return Notification.permission;
}

export class PushBlocked extends Error {
  /** "denied" (blocked for the site) or "default" (the prompt was closed). */
  answer: string;
  constructor(answer: string) {
    super("Notifications are not allowed for this site.");
    this.name = "PushBlocked";
    this.answer = answer;
  }
}

/** The subscription as POST /api/push/subscribe takes it. */
export function subscriptionBody(sub: PushSubscription) {
  const j = sub.toJSON() as { endpoint?: string; expirationTime?: number | null; keys?: { p256dh?: string; auth?: string } };
  return { endpoint: j.endpoint ?? sub.endpoint, keys: { p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" }, expirationTime: j.expirationTime ?? null };
}

/** Call from the tap handler. Throws PushBlocked, or the API's failure. */
export async function turnOnPush(publicKey: string): Promise<PushSubscription> {
  // The first thing awaited in the tap (iOS asks for it inside the gesture). When the
  // permission is already granted this answers "granted" without a prompt.
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new PushBlocked(perm);
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await api.post("/api/push/subscribe", subscriptionBody(sub), { mode: "action" });
  return sub;
}

/** Removes this browser's subscription here and on the server. */
export async function turnOffPush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    await api.del("/api/push/subscribe", { body: { endpoint: sub.endpoint }, mode: "action" });
  } catch (e) {
    // Already gone on the server: still take it off this browser.
    if (!(e instanceof ApiFailure && e.status === 404)) throw e;
  }
  await sub.unsubscribe().catch(() => false);
}

/** POST /api/push/test: one push to this user's subscriptions (3 per 10 minutes). */
export function sendTestPush(): Promise<{ sent: boolean; channel: string; error: string | null; subscriptions: number }> {
  return api.post("/api/push/test", undefined, { mode: "action" });
}
