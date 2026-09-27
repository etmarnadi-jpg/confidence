// The API client (FULL-BUILD-SPEC §1.4, §1.8). Shared by every screen.
// - Same origin, `credentials: 'include'`: the `sid` cookie is the only session.
//   No token is stored anywhere in the browser.
// - Every failure becomes one `Failure` telling the screen what to show, per the
//   §1.4 mapping. Three modes:
//     "load"   a screen loading its data (Error / Offline / Limit tiles, 404 screen);
//     "action" a button press (note line, field errors, tiles for the coach);
//     "probe"  the three "am I signed in?" checks (the `/?signed_in=1` and
//              `/?invite=` handlers, and /start/account): a 401 only means
//              "not signed in" and never redirects.
// - 401 (not probe) saves the current path as `return_to` and goes to /signin;
//   403 age_required goes to /age. (No invite gate since Part B, 26 Sep 2026.)
// - 429 busy is retried after retry_after_seconds (10), up to 3 times, with the
//   button reading "WAITING"; 503 coach_offline / coach_bad_output once after 5 s.
import { clean } from "./text.ts";
import { isSafePath, navigate } from "./router.ts";

export type Mode = "load" | "action" | "probe";

export type ErrorBody = {
  code: string;
  message: string;
  fields?: string[];
  retry_after_seconds?: number;
  metric?: string;
  limit?: number;
  [k: string]: unknown;
};

export type Failure =
  | { kind: "signin" }
  | { kind: "signed_out" }
  | { kind: "age" }
  | { kind: "note"; text: string; retryAfter?: number }
  | { kind: "limit"; metric: string; limit: number }
  | { kind: "coach" }
  | { kind: "error"; text?: string }
  | { kind: "fields"; fields: Record<string, string>; text: string }
  | { kind: "notfound" }
  | { kind: "offline" };

export class ApiFailure extends Error {
  ui: Failure;
  status: number;
  body: ErrorBody | null;
  constructor(ui: Failure, status: number, body: ErrorBody | null) {
    super(body?.message ?? ui.kind);
    this.name = "ApiFailure";
    this.ui = ui;
    this.status = status;
    this.body = body;
  }
}

export type MapOptions = {
  /** The per-tool refusal sentence (§8.4) shown for 400 wrong_photo. */
  wrongPhoto?: string;
};

const PHOTO_CODES = new Set(["wrong_photo", "unsafe_photo", "bad_photo", "photo_too_large", "photo_limit"]);

/** "email: Enter a valid email address." → "Enter a valid email address." */
function stripField(message: string, field: string): string {
  const prefix = `${field}: `;
  return message.startsWith(prefix) ? message.slice(prefix.length) : message.replace(/^[\w.]+: /, "");
}

const n0 = (s: string) => Number(s).toLocaleString("en-US");

/**
 * BH-05, §1.4: a validation message in a plain sentence. The server's own messages
 * are sentences already; zod's defaults ("String must contain at most 2000
 * character(s)") are turned into one, and anything else that reads like code
 * becomes "Check this and try again."
 */
export function plainMessage(message: string): string {
  const m = message.trim();
  let x: RegExpExecArray | null;
  if ((x = /^String must contain at most (\d+) character/.exec(m))) return `Keep it under ${n0(x[1]!)} characters.`;
  if ((x = /^String must contain at least (\d+) character/.exec(m))) return x[1] === "1" ? "Fill this in." : `Use at least ${n0(x[1]!)} characters.`;
  if ((x = /^String must contain exactly (\d+) character/.exec(m))) return `Use exactly ${n0(x[1]!)} characters.`;
  if ((x = /^Number must be less than or equal to (-?[\d.]+)/.exec(m))) return `Use ${n0(x[1]!)} or less.`;
  if ((x = /^Number must be greater than or equal to (-?[\d.]+)/.exec(m))) return `Use ${n0(x[1]!)} or more.`;
  if ((x = /^Number must be less than (-?[\d.]+)/.exec(m))) return `Use less than ${n0(x[1]!)}.`;
  if ((x = /^Number must be greater than (-?[\d.]+)/.exec(m))) return `Use more than ${n0(x[1]!)}.`;
  if ((x = /^Array must contain at most (\d+) element/.exec(m))) return `Pick at most ${n0(x[1]!)}.`;
  if ((x = /^Array must contain at least (\d+) element/.exec(m))) return `Pick at least ${n0(x[1]!)}.`;
  if (/^Expected integer, received float/.test(m)) return "Use a whole number.";
  if (/^Required$/.test(m)) return "Fill this in.";
  if (/^Invalid email$/.test(m)) return "Enter a valid email address.";
  if (/^Invalid enum value|^Invalid literal value|^Invalid discriminator/.test(m)) return "Pick one of the choices.";
  if (/^Expected .+, received |^Invalid input|^Invalid type|^Unrecognized key|^Invalid( \w+)?$/.test(m)) return "Check this and try again.";
  return m;
}

/**
 * The §1.4 mapping, as a pure function. `status` 0 means the request never got
 * an answer (network failure). Retries (busy, coach) happen before this is
 * called with the last answer.
 */
export function mapFailure(status: number, body: ErrorBody | null, mode: Mode, opts: MapOptions = {}): Failure {
  const code = body?.code ?? "";
  const message = clean(body?.message ?? "");
  if (status === 0) return { kind: "offline" };
  if (status === 401) return mode === "probe" ? { kind: "signed_out" } : { kind: "signin" };
  if (status === 403 && code === "age_required") return { kind: "age" };
  // Final fixes 2/5: 13 to 17, photos of the person are off ("Photo scans of you open at 18.").
  if (status === 403 && code === "photos_18") return { kind: "note", text: message || "Photo scans of you open at 18." };
  if (status === 403 && code === "forbidden") return mode === "action" ? { kind: "note", text: message } : { kind: "notfound" };
  if (status === 429 && code === "rate_limited") {
    const n = Math.max(1, Math.ceil(Number(body?.retry_after_seconds ?? 60)));
    return { kind: "note", text: `Slow down. Try again in ${n} seconds.`, retryAfter: n };
  }
  if (status === 429 && code === "limit_reached") return { kind: "limit", metric: String(body?.metric ?? ""), limit: Number(body?.limit ?? 0) };
  if (status === 429 && code === "busy") return { kind: "coach" };
  if (status === 503 && (code === "coach_offline" || code === "coach_bad_output")) return { kind: "coach" };
  if (PHOTO_CODES.has(code)) return { kind: "error", text: code === "wrong_photo" && opts.wrongPhoto ? opts.wrongPhoto : message };
  if (status === 400 && code === "validation_failed" && body?.fields && body.fields.length) {
    const fields: Record<string, string> = {};
    for (const f of body.fields) fields[f] = clean(plainMessage(stripField(body.message ?? "", f)));
    // The note line reads the same plain sentence as the field line (BH-05).
    const first = fields[body.fields[0]!] ?? "";
    return { kind: "fields", fields, text: `Check: ${first}` };
  }
  if (status === 400 && code === "validation_failed") return mode === "action" ? { kind: "note", text: clean(plainMessage(stripField(body?.message ?? "", ""))) } : { kind: "error" };
  if (status === 503 && code === "email_failed") return { kind: "note", text: message };
  if (status >= 500) return { kind: "error" };
  if (status === 404) return mode === "action" ? { kind: "note", text: message } : { kind: "error" };
  if (status >= 400) return mode === "action" ? { kind: "note", text: message } : { kind: "error" };
  return { kind: "error" };
}

// ---------------------------------------------------------------------------
// BH-16, §1.4: a 429 rate_limited turns every action off for N seconds. The wait is
// kept here, set by any call that got one, and read by `useWait` (src/lib/wait.ts).
let waitUntil = 0;
const waitSubs = new Set<() => void>();

/** The time (ms) until which actions stay off; 0 or past: none. */
export function rateWaitUntil(): number {
  return waitUntil;
}

export function onRateWait(fn: () => void): () => void {
  waitSubs.add(fn);
  return () => {
    waitSubs.delete(fn);
  };
}

/** Starts (or lengthens) the wait after a 429 rate_limited of `seconds`. */
export function startRateWait(seconds: number, now: number = Date.now()) {
  waitUntil = Math.max(waitUntil, now + seconds * 1000);
  waitSubs.forEach((fn) => fn());
}

function noteWait(ui: Failure) {
  if (ui.kind === "note" && ui.retryAfter) startRateWait(ui.retryAfter);
}

/** Things `call` needs from the page; replaced in unit tests. */
export const hooks = {
  fetch: (input: string, init: RequestInit) => fetch(input, init),
  sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  go: (path: string) => navigate(path),
  here: () => (typeof location === "undefined" ? "/" : location.pathname + location.search),
  store: (key: string, value: string) => {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* private mode: nothing to keep */
    }
  },
};

export type CallOptions = MapOptions & {
  mode?: Mode;
  body?: unknown;
  signal?: AbortSignal;
  /** Called with true while a busy/coach retry is waiting, false when it resumes. */
  onWait?: (waiting: boolean) => void;
  /** How to read a 2xx answer. Default: JSON (or null when empty). */
  as?: "json" | "blob" | "text" | "response";
};

async function readError(res: Response): Promise<ErrorBody | null> {
  try {
    const j = (await res.json()) as { error?: ErrorBody };
    return j && j.error && typeof j.error.code === "string" ? j.error : null;
  } catch {
    return null;
  }
}

async function send(method: string, path: string, o: CallOptions): Promise<Response | null> {
  const headers: Record<string, string> = { accept: "application/json" };
  const init: RequestInit = { method, credentials: "include", headers, signal: o.signal };
  if (o.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(o.body);
  }
  try {
    return await hooks.fetch(path, init);
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw e;
    return null;
  }
}

/** Side effects of a failure: the redirects §1.4 asks for. */
function act(ui: Failure) {
  if (ui.kind === "signin") {
    const p = hooks.here();
    if (isSafePath(p) && !p.startsWith("/signin")) hooks.store("return_to", p);
    hooks.go("/signin");
  } else if (ui.kind === "age") {
    const p = hooks.here();
    if (isSafePath(p) && !p.startsWith("/age")) hooks.store("age_return", p);
    hooks.go("/age");
  }
}

/**
 * One API call. Resolves with the answer (JSON by default) or throws an
 * `ApiFailure` whose `ui` says what to show. An abort rethrows the AbortError.
 */
export async function call<T = unknown>(method: string, path: string, o: CallOptions = {}): Promise<T> {
  const mode = o.mode ?? (method === "GET" ? "load" : "action");
  let busyTries = 0;
  let coachTries = 0;
  for (;;) {
    const res = await send(method, path, o);
    if (!res) {
      const ui = mapFailure(0, null, mode, o);
      throw new ApiFailure(ui, 0, null);
    }
    if (res.ok) {
      noteSession(method, path, res.status);
      if (o.as === "response") return res as unknown as T;
      if (o.as === "blob") return (await res.blob()) as unknown as T;
      if (o.as === "text") return (await res.text()) as unknown as T;
      const text = await res.text();
      return (text ? JSON.parse(text) : null) as T;
    }
    const body = await readError(res);
    const code = body?.code;
    if (res.status === 429 && code === "busy" && busyTries < 3) {
      busyTries++;
      o.onWait?.(true);
      await hooks.sleep(Math.max(1, Number(body?.retry_after_seconds ?? 10)) * 1000);
      o.onWait?.(false);
      continue;
    }
    if (res.status === 503 && (code === "coach_offline" || code === "coach_bad_output") && coachTries < 1) {
      coachTries++;
      o.onWait?.(true);
      await hooks.sleep(5000);
      o.onWait?.(false);
      continue;
    }
    noteSession(method, path, res.status);
    const ui = mapFailure(res.status, body, mode, o);
    noteWait(ui);
    act(ui);
    throw new ApiFailure(ui, res.status, body);
  }
}

// ---------------------------------------------------------------------------
// Fix round 1 (R1-22, R1-23): a hint, kept in localStorage.session_hint, that this browser
// was signed in at its last answer. The session cookie itself is HttpOnly (the page cannot
// read it), so /signin, /age and the 404 page ask GET /api/auth/me only when the hint is on:
// a signed-out visitor then makes no request that answers 401 (which Chromium logs as a
// console error). Set by any 2xx of a route that needs a session; cleared by any 401,
// by signing out and by deleting the account. A hint left on after the session ended only
// costs one 401, after which it is off.

const OPEN_ROUTE = /^\/api\/(health|quiz|legal\/|auth\/code$|auth\/invite|admin\/(unlock|lock)$)/;
const SIGN_OUT = /^\/api\/(auth\/logout(-all)?|account)$/;

/** What an answer says about the session (pure; the unit tests call it). */
export function sessionFrom(method: string, path: string, status: number): "on" | "off" | null {
  const p = path.split("?")[0]!;
  if (status === 401) return "off";
  if (status < 200 || status >= 300) return null;
  if (SIGN_OUT.test(p) && (p !== "/api/account" || method === "DELETE")) return "off";
  if (p.startsWith("/api/") && !OPEN_ROUTE.test(p)) return "on";
  return null;
}

function noteSession(method: string, path: string, status: number) {
  const s = sessionFrom(method, path, status);
  if (!s) return;
  try {
    if (s === "on") localStorage.setItem("session_hint", "1");
    else localStorage.removeItem("session_hint");
  } catch {
    /* private mode: no hint, the pages simply do not ask */
  }
}

/** True when this browser was signed in at its last answer (see above). */
export function sessionHint(): boolean {
  try {
    return localStorage.getItem("session_hint") === "1";
  } catch {
    return false;
  }
}

export const api = {
  get: <T = unknown>(path: string, o: CallOptions = {}) => call<T>("GET", path, o),
  post: <T = unknown>(path: string, body?: unknown, o: CallOptions = {}) => call<T>("POST", path, { ...o, body }),
  put: <T = unknown>(path: string, body?: unknown, o: CallOptions = {}) => call<T>("PUT", path, { ...o, body }),
  patch: <T = unknown>(path: string, body?: unknown, o: CallOptions = {}) => call<T>("PATCH", path, { ...o, body }),
  del: <T = unknown>(path: string, o: CallOptions = {}) => call<T>("DELETE", path, o),
};

/** The failure's `ui`, or an "error" for anything that is not an ApiFailure. */
export function failureOf(e: unknown): Failure {
  return e instanceof ApiFailure ? e.ui : { kind: "error" };
}

// ---------------------------------------------------------------------------
// Chat streaming (§1.8): POST, check 200 + text/event-stream (else read the JSON
// error and map it), read with a streaming TextDecoder, buffer, split on a blank
// line, parse `event:` and `data:` lines, JSON-parse each data.

export type StreamEvent =
  | { event: "delta"; data: { text: string } }
  | { event: "done"; data: { content: string; message_id: string; user_message_id: string; thread_id: string } }
  | { event: "error"; data: { code: string; message: string } };

/** Feeds text in; returns the complete events and keeps the rest buffered. */
export function sseParser() {
  let buf = "";
  return (chunk: string): StreamEvent[] => {
    buf += chunk.replace(/\r\n?/g, "\n");
    const out: StreamEvent[] = [];
    let at = buf.indexOf("\n\n");
    while (at !== -1) {
      const block = buf.slice(0, at);
      buf = buf.slice(at + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (data.length && (event === "delta" || event === "done" || event === "error")) {
        try {
          out.push({ event, data: JSON.parse(data.join("\n")) } as StreamEvent);
        } catch {
          /* a broken event is skipped */
        }
      }
      at = buf.indexOf("\n\n");
    }
    return out;
  };
}

/**
 * POSTs and streams the answer. Calls `onEvent` for every event. Throws an
 * ApiFailure (like `call`) when the answer is not a 200 event stream; an
 * AbortError when `signal` aborts (the caller keeps the partial text and shows
 * "Stopped.").
 */
export async function stream(path: string, body: unknown, onEvent: (e: StreamEvent) => void, o: CallOptions = {}): Promise<void> {
  const res = await call<Response>("POST", path, { ...o, body, as: "response" });
  const type = res.headers.get("content-type") ?? "";
  if (res.status !== 200 || !type.includes("text/event-stream") || !res.body) {
    const err = await readError(res);
    const ui = mapFailure(err ? res.status : 500, err, "action", o);
    act(ui);
    throw new ApiFailure(ui, res.status, err);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder("utf-8");
  const parse = sseParser();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const ev of parse(dec.decode(value, { stream: true }))) onEvent(ev);
  }
  for (const ev of parse(dec.decode() + "\n\n")) onEvent(ev);
}
