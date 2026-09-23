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
//   403 age_required goes to /age; 403 invite_required to the invite step of /start.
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
  | { kind: "invite" }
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

/** Where a 403 invite_required sends the visitor: the invite-code step of /start. */
export const INVITE_STEP = "/start/invite";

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
  if (status === 403 && code === "invite_required") return { kind: "invite" };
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
    for (const f of body.fields) fields[f] = clean(stripField(body.message ?? "", f));
    return { kind: "fields", fields, text: message };
  }
  if (status === 503 && code === "email_failed") return { kind: "note", text: message };
  if (status >= 500) return { kind: "error" };
  if (status === 404) return mode === "action" ? { kind: "note", text: message } : { kind: "error" };
  if (status >= 400) return mode === "action" ? { kind: "note", text: message } : { kind: "error" };
  return { kind: "error" };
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
  } else if (ui.kind === "invite") {
    hooks.go(INVITE_STEP);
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
    const ui = mapFailure(res.status, body, mode, o);
    act(ui);
    throw new ApiFailure(ui, res.status, body);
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
