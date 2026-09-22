import type { Env } from "../env";
import { llmBaseUrl } from "./settings";
import { ApiError } from "./errors";
import { ulid } from "./ids";

export type ModelKind = "text" | "vision";

export const MODEL_NAME: Record<ModelKind, string> = {
  text: "gpt-oss-20b",
  vision: "qwen3-vl-8b",
};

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

// ------------------------------------------------------------------ §5.1 text gateway

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface TextCall<T> {
  /** What the call is for, logged in model_calls.kind (e.g. "plan"). */
  purpose: string;
  userId: string | null;
  system: string;
  messages: ChatMessage[];
  /** JSON schema for response_format; the reply must then parse and pass `validate`. */
  json_schema?: { name: string; schema: Record<string, unknown> };
  /** Returns the typed value, or null when the model's JSON is not acceptable. */
  validate?: (value: unknown) => T | null;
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
}

type Attempt =
  | { ok: true; content: string; prompt_tokens: number | null; completion_tokens: number | null }
  | { ok: false; offline: boolean; error: string; prompt_tokens?: number | null; completion_tokens?: number | null };

async function logCall(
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

/**
 * callText: POST <base>/text/v1/chat/completions (gpt-oss-20b), temperature
 * 0.4, reasoning_effort low, json_schema response_format when given.
 * 60 s timeout per attempt; one retry on a network error, a model error or
 * JSON that does not parse/validate (the retry adds "Return only valid JSON").
 * Every attempt is logged in model_calls (no prompt text, no key).
 * Throws ApiError coach_offline (unreachable) or coach_bad_output (bad JSON twice).
 */
export async function callText<T = string>(env: Env, call: TextCall<T>): Promise<TextResult<T>> {
  const url = await modelUrl(env, "text", "/v1/chat/completions");
  const started = Date.now();
  if (!url) {
    await logCall(env, { userId: call.userId, purpose: call.purpose, model: MODEL_NAME.text, ms: 0, ok: false, error: "no_base_url", pt: null, ct: null });
    throw new ApiError("coach_offline", "The coach is offline right now. Try again soon.");
  }
  let lastOffline = true;
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const messages: ChatMessage[] = [{ role: "system", content: call.system }, ...call.messages];
    if (attempt === 2 && !lastOffline) {
      messages.push({ role: "user", content: "Your last reply was not valid. Return only valid JSON that matches the schema." });
    }
    const t0 = Date.now();
    const r = await attemptText(env, url, call, messages);
    let value: T | null = null;
    let res: Attempt = r;
    if (r.ok) {
      if (call.json_schema || call.validate) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(r.content);
        } catch {
          parsed = undefined;
        }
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
      model: MODEL_NAME.text,
      ms,
      ok: res.ok,
      error: res.ok ? null : res.error,
      pt: res.prompt_tokens ?? null,
      ct: res.completion_tokens ?? null,
    });
    console.log(JSON.stringify({ model_call: call.purpose, attempt, ok: res.ok, ms, error: res.ok ? undefined : res.error }));
    if (res.ok && r.ok && value !== null) {
      return { value, content: r.content, ms: Date.now() - started, attempts: attempt, prompt_tokens: r.prompt_tokens, completion_tokens: r.completion_tokens };
    }
    if (!res.ok) {
      lastOffline = res.offline;
      lastError = res.error;
    }
  }
  if (lastOffline) throw new ApiError("coach_offline", "The coach is offline right now. Try again soon.", { reason: lastError });
  throw new ApiError("coach_bad_output", "The coach gave an answer we could not use. Try again.", { reason: lastError });
}

async function attemptText<T>(env: Env, url: string, call: TextCall<T>, messages: ChatMessage[]): Promise<Attempt> {
  const body: Record<string, unknown> = {
    model: MODEL_NAME.text,
    messages,
    temperature: 0.4,
    reasoning_effort: "low",
    max_tokens: call.max_tokens,
  };
  if (call.json_schema) {
    body.response_format = { type: "json_schema", json_schema: { name: call.json_schema.name, strict: true, schema: call.json_schema.schema } };
  }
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
  let data: any;
  try {
    data = await res.json();
  } catch {
    return { ok: false, offline: true, error: "bad_response" };
  }
  const choice = data?.choices?.[0];
  const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
  const pt = typeof data?.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null;
  const ct = typeof data?.usage?.completion_tokens === "number" ? data.usage.completion_tokens : null;
  if (choice?.finish_reason === "length") return { ok: false, offline: false, error: "cut_off", prompt_tokens: pt, completion_tokens: ct };
  if (!content.trim()) return { ok: false, offline: false, error: "empty", prompt_tokens: pt, completion_tokens: ct };
  return { ok: true, content, prompt_tokens: pt, completion_tokens: ct };
}
