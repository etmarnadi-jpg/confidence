import type { Env } from "../env";
import adminConfig from "../../admin.json";

/** Values that change without a deploy. Cached for 30 s per isolate. */
const cache = new Map<string, { value: string | null; at: number }>();
const TTL_MS = 30_000;

export async function getSetting(env: Env, key: string, fresh = false): Promise<string | null> {
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>();
  const value = row?.value ?? null;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(key, value, new Date().toISOString())
    .run();
  cache.set(key, { value, at: Date.now() });
}

/**
 * Where the Spark is right now. The tunnel writes this row each time it
 * starts, so a restarted tunnel heals itself without a deploy.
 */
export async function llmBaseUrl(env: Env): Promise<string> {
  const stored = await getSetting(env, "llm_base_url");
  return (stored ?? env.LLM_BASE_URL ?? "").replace(/\/+$/, "");
}

export function adminEmails(): string[] {
  return (adminConfig.admin_emails as string[]).map((e) => e.toLowerCase());
}

export async function deleteSetting(env: Env, key: string): Promise<void> {
  await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(key).run();
  cache.delete(key);
}
