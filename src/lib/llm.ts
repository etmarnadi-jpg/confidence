// §5.1 model gateway: callText, callVision, streamText. Every call: 60 s
// timeout, one retry, zod validation, the D1 concurrency guard, and one
// model_calls row per attempt (no prompt text, no photo, no key).
import type { Env } from "../env";
import { llmBaseUrl } from "./settings";
import { ApiError } from "./errors";
import { ulid } from "./ids";
import { acquireSlot, releaseSlot } from "./inflight";
import { chatBody, imagePart, MODEL_NAME, parseJson, readCompletion, type ChatMessage, type JsonSchemaSpec, type ModelKind, type Part } from "./model-body";

export { MODEL_NAME, type ModelKind, type ChatMessage };

/** One model call is always: base URL + /text or /vision + the OpenAI path. */
export async function modelUrl(env: Env, kind: ModelKind, path: string): Promise<string | null> {
  const base = await llmBaseUrl(env);
  if (!base) return null;
  return `${base}/${kind}${path}`;
}

/** Cheap liveness check used by /api/health. Cached 30 s per isolate. */
const pingCache = new Map<ModelKind, { online: boolean; at: number }>();
const PING_TTL_MS = 30_000;

export async function pingModel(env: Env, kind: ModelKind): Promise<boolean> {
  const hit = pingCache.get(kind);
  if (hit && Date.now() - hit.at < PING_TTL_MS) return hit.online;

  let online = false;
  const url = await modelUrl(env, kind, "/v1/models");
  if (url) {
    try {
      const res = await fetch(url, {
        headers: { authorization: `Bearer ${env.LLM_API_KEY}` },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const body = (await res.json()) as { data?: Array<{ id?: string }> };
        online = Array.isArray(body.data) && body.data.length > 0;
      }
    } catch {
      online = false;
    }
  }
  pingCache.set(kind, { online, at: Date.now() });
  return online;
}

// ------------------------------------------------------------------ calls

export interface TextCall<T> {
  /** What the call is for, logged in model_calls.kind (e.g. "plan", "scan_food"). */
  purpose: string;
  userId: string | null;
  system: string;
  messages: ChatMessage[];
  /** JSON schema for response_format; the reply must then parse and pass `validate`. */
  json_schema?: JsonSchemaSpec;
  /** Returns the typed value, or null when the model's JSON is not acceptable. */
  validate?: (value: unknown) => T | null;
  max_tokens: number;
  timeout_ms?: number;
  /**
   * Text model only: pre-fill gpt-oss's thinking with this short line (a last
   * assistant turn), so it writes the JSON at once. Measured 22 Sep 2026 on the
   * shared 20b server: a recipe went from 26-81 s (500-1,500 tokens, mostly
   * thinking, some hitting the cap) to 7-18 s (100-250 tokens), 9/9 valid.
   */
  prefill_reasoning?: string;
}

export interface VisionCall<T> {
  purpose: string;
  userId: string | null;
  system: string;
  text: string;
  /** Base64 (no data: prefix) and the sniffed mime type. Never stored, never logged. */
  images: { base64: string; mime: string }[];
  json_schema: JsonSchemaSpec;
  validate: (value: unknown) => T | null;
  max_tokens: number;
  timeout_ms?: number;
}

export interface TextResult<T> {
  value: T;
  content: string;
  ms: number;
  attempts: number;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  model: string;
}

type Attempt =
  | { ok: true; content: string; prompt_tokens: number | null; completion_tokens: number | null }
  | { ok: false; offline: boolean; error: string; prompt_tokens?: number | null; completion_tokens?: number | null };

export async function logCall(
  env: Env,
  row: { userId: string | null; purpose: string; model: string; ms: number; ok: boolean; error: string | null; pt: number | null; ct: number | null },
) {
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(
      `INSERT INTO model_calls (id, user_id, kind, model, ms, ok, error, prompt_tokens, completion_tokens, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(ulid(), row.userId, row.purpose, row.model, row.ms, row.ok ? 1 : 0, row.error, row.pt, row.ct, now, now)
      .run();
  } catch (err) {
    console.log(JSON.stringify({ model_call_log_error: String(err instanceof Error ? err.message : err) }));
  }
}

const offlineError = (reason: string) => new ApiError("coach_offline", "The coach is offline right now. Try again soon.", { reason });

/**
 * callText: POST <base>/text/v1/chat/completions (gpt-oss-20b), temperature
 * 0.4, reasoning_effort low, json_schema response_format when given.
 * Throws ApiError coach_offline (unreachable), coach_bad_output (bad JSON twice) or busy.
 */
export function callText<T = string>(env: Env, call: TextCall<T>): Promise<TextResult<T>> {
  return callModel(env, "text", call);
}

/** callVision: the same at <base>/vision/... (qwen3-vl-8b), images as data: URL parts before the text. */
export function callVision<T>(env: Env, call: VisionCall<T>): Promise<TextResult<T>> {
  const content: Part[] = [...call.images.map((i) => imagePart(i.base64, i.mime)), { type: "text", text: call.text }];
  return callModel(env, "vision", {
    purpose: call.purpose,
    userId: call.userId,
    system: call.system,
    messages: [{ role: "user", content }],
    json_schema: call.json_schema,
    validate: call.validate,
    max_tokens: call.max_tokens,
    timeout_ms: call.timeout_ms,
  });
}

/**
 * Timeout 60 s per attempt; one retry on a network error, a model error or JSON
 * that does not parse/validate (the retry adds "Return only valid JSON").
 */
async function callModel<T>(env: Env, kind: ModelKind, call: TextCall<T>): Promise<TextResult<T>> {
  const model = MODEL_NAME[kind];
  const url = await modelUrl(env, kind, "/v1/chat/completions");
  const started = Date.now();
  if (!url) {
    await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: 0, ok: false, error: "no_base_url", pt: null, ct: null });
    throw offlineError("no_base_url");
  }
  let lastOffline = true;
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const messages: ChatMessage[] = [{ role: "system", content: call.system }, ...call.messages];
    if (attempt === 2 && !lastOffline) {
      messages.push({ role: "user", content: "Your last reply was not valid. Return only valid JSON that matches the schema." });
    }
    if (kind === "text" && call.prefill_reasoning) messages.push({ role: "assistant", content: "", reasoning_content: call.prefill_reasoning });
    let slot: string;
    try {
      slot = await acquireSlot(env, kind);
    } catch (err) {
      await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: 0, ok: false, error: "busy", pt: null, ct: null });
      throw err;
    }
    const t0 = Date.now();
    let r: Attempt;
    try {
      r = await attempt1(env, url, kind, call, messages);
    } finally {
      await releaseSlot(env, slot);
    }
    let value: T | null = null;
    let res: Attempt = r;
    if (r.ok) {
      if (call.json_schema || call.validate) {
        const parsed = parseJson(r.content);
        value = parsed === undefined ? null : call.validate ? call.validate(parsed) : (parsed as T);
        if (value === null) res = { ok: false, offline: false, error: parsed === undefined ? "invalid_json" : "schema_mismatch", prompt_tokens: r.prompt_tokens, completion_tokens: r.completion_tokens };
      } else {
        value = r.content as unknown as T;
      }
    }
    const ms = Date.now() - t0;
    await logCall(env, {
      userId: call.userId,
      purpose: call.purpose,
      model,
      ms,
      ok: res.ok,
      error: res.ok ? null : res.error,
      pt: res.prompt_tokens ?? null,
      ct: res.completion_tokens ?? null,
    });
    console.log(JSON.stringify({ model_call: call.purpose, attempt, ok: res.ok, ms, error: res.ok ? undefined : res.error }));
    if (res.ok && r.ok && value !== null) {
      return { value, content: r.content, ms: Date.now() - started, attempts: attempt, prompt_tokens: r.prompt_tokens, completion_tokens: r.completion_tokens, model };
    }
    if (!res.ok) {
      lastOffline = res.offline;
      lastError = res.error;
    }
  }
  if (lastOffline) throw offlineError(lastError);
  throw new ApiError("coach_bad_output", "The coach gave an answer we could not use. Try again.", { reason: lastError });
}

async function attempt1<T>(env: Env, url: string, kind: ModelKind, call: TextCall<T>, messages: ChatMessage[]): Promise<Attempt> {
  const body = chatBody(kind, { messages, max_tokens: call.max_tokens, json_schema: call.json_schema });
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${env.LLM_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(call.timeout_ms ?? 60_000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return { ok: false, offline: true, error: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
  if (!res.ok) {
    // 5xx / 401 / tunnel errors: treat as offline (nothing usable came back).
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, offline: true, error: `http_${res.status}` };
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return { ok: false, offline: true, error: name === "TimeoutError" || name === "AbortError" ? "timeout" : "bad_response" };
  }
  const c = readCompletion(data);
  if (c.finish_reason === "length") return { ok: false, offline: false, error: "cut_off", prompt_tokens: c.prompt_tokens, completion_tokens: c.completion_tokens };
  if (!c.content.trim()) return { ok: false, offline: false, error: "empty", prompt_tokens: c.prompt_tokens, completion_tokens: c.completion_tokens };
  return { ok: true, content: c.content, prompt_tokens: c.prompt_tokens, completion_tokens: c.completion_tokens };
}

// ------------------------------------------------------------------ streaming (coach chat)

export interface StreamCall {
  purpose: string;
  userId: string | null;
  system: string;
  messages: ChatMessage[];
  max_tokens: number;
  /** As TextCall.prefill_reasoning: fewer thinking tokens = a faster reply and fewer chunks to read (CPU). */
  prefill_reasoning?: string;
}

export interface StreamEnd {
  ok: boolean;
  content: string;
  completion_tokens: number | null;
  error?: string;
}

export interface StreamHooks {
  /** Called once when the model is done (ok) or failed mid-stream. Returns the `done` payload extras. */
  onEnd: (end: StreamEnd) => Promise<Record<string, unknown>>;
  waitUntil: (p: Promise<unknown>) => void;
}

const enc = new TextEncoder();
/** R12: a delta is sent once this many characters are waiting, or this long after the last one. */
export const DELTA_MIN_CHARS = 64;
export const DELTA_MIN_MS = 50;
const sse = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

/**
 * streamText: callText with `stream: true`. Opens the upstream stream first
 * (60 s to answer, one retry, busy/offline errors thrown as ApiError so the
 * route answers with a normal JSON error), then returns a text/event-stream
 * Response: `event: delta` {text} for each piece of the answer (reasoning is
 * never forwarded), then `event: done` {content, ...onEnd extras}, or
 * `event: error` {code, message} if the model stops half way.
 */
export async function streamText(env: Env, call: StreamCall, hooks: StreamHooks): Promise<Response> {
  const model = MODEL_NAME.text;
  const url = await modelUrl(env, "text", "/v1/chat/completions");
  if (!url) {
    await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: 0, ok: false, error: "no_base_url", pt: null, ct: null });
    throw offlineError("no_base_url");
  }
  const messages: ChatMessage[] = [{ role: "system", content: call.system }, ...call.messages];
  if (call.prefill_reasoning) messages.push({ role: "assistant", content: "", reasoning_content: call.prefill_reasoning });
  const body = JSON.stringify(chatBody("text", { messages, max_tokens: call.max_tokens, stream: true }));

  let upstream: Response | null = null;
  let slot = "";
  let ctrl: AbortController | null = null;
  let firstTimer: ReturnType<typeof setTimeout> | null = null;
  let t0 = Date.now();
  let lastError = "";
  for (let attempt = 1; attempt <= 2 && !upstream; attempt++) {
    try {
      slot = await acquireSlot(env, "text");
    } catch (err) {
      await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: 0, ok: false, error: "busy", pt: null, ct: null });
      throw err;
    }
    t0 = Date.now();
    ctrl = new AbortController();
    firstTimer = setTimeout(() => ctrl?.abort(), 60_000);
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${env.LLM_API_KEY}`, "content-type": "application/json" },
        body,
        signal: ctrl.signal,
      });
      if (r.ok && r.body) upstream = r;
      else {
        await r.body?.cancel().catch(() => undefined);
        lastError = `http_${r.status}`;
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      lastError = name === "AbortError" || name === "TimeoutError" ? "timeout" : "network";
    }
    if (!upstream) {
      clearTimeout(firstTimer);
      await releaseSlot(env, slot);
      await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: Date.now() - t0, ok: false, error: lastError, pt: null, ct: null });
    }
  }
  if (!upstream) throw offlineError(lastError);

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const reader = upstream.body!.getReader();
  const dec = new TextDecoder();

  const pump = (async () => {
    let buf = "";
    let content = "";
    let pt: number | null = null;
    let ct: number | null = null;
    let finish: string | null = null;
    let error: string | undefined;
    // Whole reply capped at 120 s after the first byte.
    const hardTimer = setTimeout(() => ctrl?.abort(), 120_000);
    // R12: one `delta` per ≥ 50 ms or ≥ 64 characters (not one per token or per read):
    // fewer events to encode and write keeps CPU down on the free plan. Same event format.
    let pending = "";
    let lastFlush = Date.now();
    const flush = async (force: boolean) => {
      if (!pending || (!force && pending.length < DELTA_MIN_CHARS && Date.now() - lastFlush < DELTA_MIN_MS)) return;
      const text = pending;
      pending = "";
      lastFlush = Date.now();
      await writer.write(sse("delta", { text }));
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        clearTimeout(firstTimer);
        // One streaming decoder for the whole reply (a character split across reads stays whole).
        buf += dec.decode(value, { stream: true });
        let pieces = "";
        // Split once per read (not a slice per line: that copied the rest of the buffer every line).
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") continue;
          // Reasoning chunks ({"reasoning_content": …}) are never forwarded: skip them unparsed.
          if (!payload.includes('{"content":"') && !payload.includes('"finish_reason":"') && !payload.includes('"usage"')) continue;
          let chunk: any;
          try {
            chunk = JSON.parse(payload);
          } catch {
            continue;
          }
          const choice = chunk?.choices?.[0];
          const piece = choice?.delta?.content;
          if (typeof piece === "string" && piece.length) pieces += piece;
          if (typeof choice?.finish_reason === "string") finish = choice.finish_reason;
          if (typeof chunk?.usage?.completion_tokens === "number") {
            ct = chunk.usage.completion_tokens;
            pt = typeof chunk.usage.prompt_tokens === "number" ? chunk.usage.prompt_tokens : pt;
          }
        }
        if (pieces) {
          content += pieces;
          pending += pieces;
          await flush(false);
        }
      }
      buf += dec.decode();
      await flush(true);
      if (!content.trim()) error = finish === "length" ? "cut_off" : "empty";
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      error = name === "AbortError" || name === "TimeoutError" ? "timeout" : "stream_broken";
    } finally {
      clearTimeout(firstTimer);
      clearTimeout(hardTimer);
      await releaseSlot(env, slot);
    }
    const ok = !error;
    await logCall(env, { userId: call.userId, purpose: call.purpose, model, ms: Date.now() - t0, ok, error: error ?? null, pt, ct });
    console.log(JSON.stringify({ model_call: call.purpose, stream: true, ok, ms: Date.now() - t0, error }));
    try {
      const extra = await hooks.onEnd({ ok, content, completion_tokens: ct, error });
      if (ok) await writer.write(sse("done", { content, tokens: ct, finish_reason: finish, ...extra }));
      else await writer.write(sse("error", { code: "coach_offline", message: "The coach stopped half way. Try again.", reason: error }));
    } catch (err) {
      await writer.write(sse("error", { code: "server_error", message: "Something went wrong." })).catch(() => undefined);
      console.log(JSON.stringify({ stream_end_error: String(err instanceof Error ? err.message : err) }));
    }
    await writer.close().catch(() => undefined);
  })();
  hooks.waitUntil(pump);

  return new Response(readable, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
