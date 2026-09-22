// §5.1 moderation pre-check for every image, cached by SHA-256 for 1 h in D1
// `moderation_cache` (one place, so every Worker instance shares it). Only the
// hash and the answer are kept, never the image.
import type { Env } from "../env";
import { ApiError } from "./errors";
import { callVision } from "./llm";
import { ACCEPTS, MODERATION_MAX_TOKENS, MODERATION_SYSTEM, MODERATION_USER, moderationJsonSchema, moderationSchema, WANTS, type Moderation } from "../prompts/moderation";
import type { ScanImage } from "./scan-images";

const TTL_MS = 60 * 60 * 1000;

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let s = "";
  for (const b of d) s += b.toString(16).padStart(2, "0");
  return s;
}

export async function classify(env: Env, userId: string, img: ScanImage): Promise<{ m: Moderation; cached: boolean }> {
  const sha = await sha256Hex(img.bytes);
  const now = Date.now();
  const row = await env.DB.prepare("SELECT category, unsafe FROM moderation_cache WHERE sha = ? AND expires_at > ?")
    .bind(sha, new Date(now).toISOString())
    .first<{ category: string; unsafe: number }>();
  if (row) {
    const m = moderationSchema.safeParse({ category: row.category, unsafe: row.unsafe === 1 });
    if (m.success) return { m: m.data, cached: true };
  }
  const res = await callVision(env, {
    purpose: "moderation",
    userId,
    system: MODERATION_SYSTEM,
    text: MODERATION_USER,
    images: [img],
    json_schema: { name: "moderation", schema: moderationJsonSchema },
    validate: (v) => {
      const p = moderationSchema.safeParse(v);
      return p.success ? p.data : null;
    },
    max_tokens: MODERATION_MAX_TOKENS,
    timeout_ms: 30_000,
  });
  const m = res.value;
  const until = Date.now() + TTL_MS;
  await env.DB.prepare(
    `INSERT INTO moderation_cache (sha, category, unsafe, expires_at, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(sha) DO UPDATE SET category = excluded.category, unsafe = excluded.unsafe, expires_at = excluded.expires_at`,
  )
    .bind(sha, m.category, m.unsafe ? 1 : 0, new Date(until).toISOString(), new Date().toISOString())
    .run();
  return { m, cached: false };
}

/** Throws 400 unsafe_photo / wrong_photo unless the image suits `use` (a scan kind or "recipe"). */
export async function moderate(env: Env, userId: string, use: keyof typeof ACCEPTS, img: ScanImage): Promise<Moderation> {
  const { m } = await classify(env, userId, img);
  if (m.unsafe) throw new ApiError("unsafe_photo", "We can't use this photo. Please send a different one.");
  const ok = ACCEPTS[use] ?? [];
  if (!ok.includes(m.category)) {
    throw new ApiError("wrong_photo", `This looks like ${m.category === "other" ? "something else" : m.category}. Please send ${WANTS[use]}.`, {
      category: m.category,
      expected: ok,
    });
  }
  return m;
}
