import type { Env } from "../env";
import { llmBaseUrl } from "./settings";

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
