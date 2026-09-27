// §4.11 Coach: scans, voice, chat (SSE), suggestions, recipes, usage.
// Every model route counts against the daily limits (limits.json / settings)
// and answers 503 coach_offline when the Spark is down. A photo lives only in
// memory for the request unless the body says save: true.
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { refusePersonPhotosUnder18 } from "../lib/auth";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { body, q, query } from "../lib/validate";
import { todayFor, userCtx, type UserCtx } from "../lib/plans";
import { allLimits, METRICS, refundQuota, takeQuota, type Metric } from "../lib/limits";
import { callText, callVision, streamText, type ChatMessage } from "../lib/llm";
import { moderate } from "../lib/moderation";
import { readImage, type ScanImage } from "../lib/scan-images";
import { SCAN_COLS, SCAN_KINDS, scanOut, storeScan, type ScanKind, type ScanRow } from "../lib/scans";
import { checkPhotoCount, MAX_SAVED_SCAN_PHOTOS, readPhotoBytes } from "../lib/photos";
import { PREFILL } from "../prompts/common";
import { coachContext } from "../lib/coach-context";
import { VOICE_PROMPTS } from "../lib/seed";
import { countFillers, paceWpm } from "../lib/voice-metrics";
import { PHYSIQUE_MAX_TOKENS, PHYSIQUE_SYSTEM, physiqueFinalize, physiqueJsonSchema, physiqueModelSchema, physiqueSummary, physiqueUserText } from "../prompts/physique";
import { FOOD_MAX_TOKENS, FOOD_SYSTEM, foodFinalize, foodJsonSchema, foodModelSchema, foodSummary, foodTextOnlyUser, foodUserText } from "../prompts/food";
import { POSTURE_MAX_TOKENS, POSTURE_SYSTEM, POSTURE_USER, postureFinalize, postureJsonSchema, postureModelSchema, postureSummary } from "../prompts/posture";
import { OUTFIT_MAX_TOKENS, OUTFIT_SYSTEM, outfitFinalize, outfitJsonSchema, outfitModelSchema, outfitSummary, outfitUserText } from "../prompts/outfit";
import { VOICE_MAX_TOKENS, VOICE_SYSTEM, voiceFinalize, voiceJsonSchema, voiceModelSchema, voiceUserMessage } from "../prompts/voice";
import {
  GOALS as RECIPE_GOALS,
  INGREDIENTS_MAX_TOKENS,
  INGREDIENTS_SYSTEM,
  INGREDIENTS_USER,
  ingredientsJsonSchema,
  ingredientsSchema,
  RECIPES_MAX_TOKENS,
  RECIPES_PREFILL,
  RECIPES_TIMEOUT_MS,
  MAX_SEEN_INGREDIENTS,
  RECIPES_SYSTEM,
  recipesFinalize,
  recipeJsonSchema,
  recipeModelSchema,
  normalizeRecipe,
  RECIPE_STYLES,
  recipesModelSchema,
  recipesUserMessage,
} from "../prompts/recipes";
import { CHAT_HISTORY, CHAT_MAX_TOKENS, coachSystem, suggestions, threadTitle } from "../prompts/coach";

export const coach = new Hono<AppEnv>();
gate(coach, "/api/coach", "/api/usage");

type C = Context<AppEnv>;

const zv = <T,>(schema: z.ZodType<T>) => (v: unknown): T | null => {
  const p = schema.safeParse(v);
  return p.success ? p.data : null;
};

const image = z.string().min(8, "Send the photo as base64.");
const save = z.boolean().optional();

/** Model trouble is not the user's fault: give the use back, then rethrow. */
const MODEL_FAILURES = new Set(["coach_offline", "coach_bad_output", "busy"]);
async function withQuota<T>(c: C, u: UserCtx, metric: Metric, fn: () => Promise<T>): Promise<T> {
  const today = todayFor(u);
  await takeQuota(c.env, u.id, metric, today, u.timezone);
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError && MODEL_FAILURES.has(err.code)) await refundQuota(c.env, u.id, metric, today);
    throw err;
  }
}

async function finishScan(c: C, u: UserCtx, kind: ScanKind, input_text: string | null, result: unknown, summary: string, model: string, ms: number, doSave: boolean, images: ScanImage[]) {
  const stored = await storeScan(c.env, u.id, todayFor(u), { kind, input_text, result, model, ms, save: doSave, images, summary });
  return c.json({
    scan_id: stored.scan_id,
    kind,
    result,
    summary,
    saved: doSave,
    photos: stored.photo_ids.map((p) => ({ id: p, url: `/api/coach/scans/${stored.scan_id}/photos/${p}` })),
    model,
    ms,
    xp_awarded: stored.xp_awarded,
    quests_advanced: stored.quests_advanced,
    badges_earned: stored.badges_earned,
  });
}

// ------------------------------------------------------------------ scans

// POST /api/coach/scan/physique { front, side?, save? }
coach.post("/api/coach/scan/physique", async (c) => {
  refusePersonPhotosUnder18(c.get("user")); // final fixes 2/5: 13 to 17, no photos of the person
  const input = await body(c, z.object({ front: image, side: image.optional(), save }).strict());
  const imgs = [readImage(input.front, "front"), ...(input.side ? [readImage(input.side, "side")] : [])];
  const u = await userCtx(c.env, c.get("userId"));
  if (input.save === true) await checkPhotoCount(c.env.DB, u.id, ["scan"], imgs.length, MAX_SAVED_SCAN_PHOTOS, "saved scan photos");
  const res = await withQuota(c, u, "scan", async () => {
    for (const img of imgs) await moderate(c.env, u.id, "physique", img);
    return callVision(c.env, {
      purpose: "scan_physique",
      userId: u.id,
      system: PHYSIQUE_SYSTEM,
      text: physiqueUserText(imgs.length > 1),
      images: imgs,
      json_schema: { name: "physique_scan", schema: physiqueJsonSchema },
      validate: zv(physiqueModelSchema),
      max_tokens: PHYSIQUE_MAX_TOKENS,
    });
  });
  const result = physiqueFinalize(res.value);
  return finishScan(c, u, "physique", null, result, physiqueSummary(result), res.model, res.ms, input.save === true, imgs);
});

// POST /api/coach/scan/food { image?, text?, save? } (at least one of image / text)
coach.post("/api/coach/scan/food", async (c) => {
  const input = await body(
    c,
    z
      .object({ image: image.optional(), text: z.string().trim().min(2).max(1000).optional(), save })
      .strict()
      .refine((v) => v.image || v.text, { message: "Send a photo (image) or a description (text)." }),
  );
  const imgs = input.image ? [readImage(input.image, "image")] : [];
  const u = await userCtx(c.env, c.get("userId"));
  if (input.save === true) await checkPhotoCount(c.env.DB, u.id, ["scan"], imgs.length, MAX_SAVED_SCAN_PHOTOS, "saved scan photos");
  const res = await withQuota(c, u, "scan", async () => {
    if (imgs[0]) {
      await moderate(c.env, u.id, "food", imgs[0]);
      return callVision(c.env, {
        purpose: "scan_food",
        userId: u.id,
        system: FOOD_SYSTEM,
        text: foodUserText(input.text),
        images: imgs,
        json_schema: { name: "food_scan", schema: foodJsonSchema },
        validate: zv(foodModelSchema),
        max_tokens: FOOD_MAX_TOKENS,
      });
    }
    return callText(c.env, {
      purpose: "scan_food_text",
      userId: u.id,
      system: FOOD_SYSTEM,
      messages: [{ role: "user", content: foodTextOnlyUser(input.text!) }],
      json_schema: { name: "food_scan", schema: foodJsonSchema },
      validate: zv(foodModelSchema),
      max_tokens: FOOD_MAX_TOKENS + 800,
      // Measured Phase 6: 19-21 s → 7 s (335-428 → 117-122 tokens), 6/6 valid.
      prefill_reasoning: PREFILL,
    });
  });
  const result = foodFinalize(res.value);
  return finishScan(c, u, "food", input.text ?? null, result, foodSummary(result), res.model, res.ms, input.save === true && imgs.length > 0, imgs);
});

// POST /api/coach/scan/posture { side, save? }
coach.post("/api/coach/scan/posture", async (c) => {
  refusePersonPhotosUnder18(c.get("user")); // final fixes 2/5: 13 to 17, no photos of the person
  const input = await body(c, z.object({ side: image, save }).strict());
  const imgs = [readImage(input.side, "side")];
  const u = await userCtx(c.env, c.get("userId"));
  if (input.save === true) await checkPhotoCount(c.env.DB, u.id, ["scan"], imgs.length, MAX_SAVED_SCAN_PHOTOS, "saved scan photos");
  const res = await withQuota(c, u, "scan", async () => {
    await moderate(c.env, u.id, "posture", imgs[0]!);
    return callVision(c.env, {
      purpose: "scan_posture",
      userId: u.id,
      system: POSTURE_SYSTEM,
      text: POSTURE_USER,
      images: imgs,
      json_schema: { name: "posture_scan", schema: postureJsonSchema },
      validate: zv(postureModelSchema),
      max_tokens: POSTURE_MAX_TOKENS,
    });
  });
  const result = postureFinalize(res.value);
  return finishScan(c, u, "posture", null, result, postureSummary(result), res.model, res.ms, input.save === true, imgs);
});

// POST /api/coach/scan/outfit { image, occasion, save? }
coach.post("/api/coach/scan/outfit", async (c) => {
  refusePersonPhotosUnder18(c.get("user")); // final fixes 2/5: 13 to 17, no photos of the person
  const input = await body(c, z.object({ image, occasion: z.string().trim().min(2).max(120), save }).strict());
  const imgs = [readImage(input.image, "image")];
  const u = await userCtx(c.env, c.get("userId"));
  if (input.save === true) await checkPhotoCount(c.env.DB, u.id, ["scan"], imgs.length, MAX_SAVED_SCAN_PHOTOS, "saved scan photos");
  const res = await withQuota(c, u, "scan", async () => {
    await moderate(c.env, u.id, "outfit", imgs[0]!);
    return callVision(c.env, {
      purpose: "scan_outfit",
      userId: u.id,
      system: OUTFIT_SYSTEM,
      text: outfitUserText(input.occasion),
      images: imgs,
      json_schema: { name: "outfit_scan", schema: outfitJsonSchema },
      validate: zv(outfitModelSchema),
      max_tokens: OUTFIT_MAX_TOKENS,
    });
  });
  const result = outfitFinalize(res.value, input.occasion);
  return finishScan(c, u, "outfit", input.occasion, result, outfitSummary(result), res.model, res.ms, input.save === true, imgs);
});

const scanKind = z.string().refine((k) => SCAN_KINDS.includes(k as ScanKind), "kind must be physique, food, posture or outfit.");

// GET /api/coach/scans?kind=&limit=&cursor= → saved ones + the last 30 days
coach.get("/api/coach/scans", async (c) => {
  const { kind, limit, cursor = null } = query(c, z.object({ kind: scanKind.optional(), limit: q.limit(20, 50), cursor: q.cursor() }));
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const r = await c.env.DB.prepare(
    `SELECT ${SCAN_COLS} FROM scans
      WHERE user_id = ?1 AND deleted_at IS NULL AND (saved = 1 OR created_at >= ?2)
        AND (?3 IS NULL OR kind = ?3) AND (?4 IS NULL OR id < ?4)
      ORDER BY id DESC LIMIT ?5`,
  )
    .bind(c.get("userId"), since, kind ?? null, cursor, limit + 1)
    .all<ScanRow>();
  const rows = r.results.slice(0, limit);
  return c.json({ items: rows.map(scanOut), next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null });
});

async function ownScan(c: C): Promise<ScanRow> {
  const row = await c.env.DB.prepare(`SELECT ${SCAN_COLS} FROM scans WHERE id = ? AND user_id = ? AND deleted_at IS NULL`)
    .bind(c.req.param("id"), c.get("userId"))
    .first<ScanRow>();
  if (!row) throw new ApiError("not_found", "No such scan.");
  return row;
}

coach.get("/api/coach/scans/:id", async (c) => c.json({ scan: scanOut(await ownScan(c)) }));

// GET /api/coach/scans/:id/photos/:photoId (added) → the saved photo's bytes
coach.get("/api/coach/scans/:id/photos/:photoId", async (c) => {
  const scan = scanOut(await ownScan(c));
  const pid = c.req.param("photoId");
  if (!scan.photos.some((p) => p.id === pid)) return fail(c, "not_found", "No such photo.");
  const ph = await c.env.DB.prepare("SELECT mime FROM photos WHERE id = ? AND user_id = ?").bind(pid, c.get("userId")).first<{ mime: string }>();
  const bytes = ph ? await readPhotoBytes(c.env.DB, pid, c.get("userId")) : null;
  if (!ph || !bytes) return fail(c, "not_found", "No such photo.");
  return new Response(bytes, { headers: { "content-type": ph.mime, "cache-control": "private, max-age=3600" } });
});

// DELETE /api/coach/scans/:id → the scan and its photos are gone
coach.delete("/api/coach/scans/:id", async (c) => {
  const scan = scanOut(await ownScan(c));
  const userId = c.get("userId");
  const stmts = [
    ...scan.photos.map((p) => c.env.DB.prepare("DELETE FROM photos WHERE id = ? AND user_id = ?").bind(p.id, userId)),
    c.env.DB.prepare("UPDATE meals SET scan_id = NULL, updated_at = ? WHERE scan_id = ? AND user_id = ?").bind(nowIso(), scan.id, userId),
    c.env.DB.prepare("DELETE FROM scans WHERE id = ? AND user_id = ?").bind(scan.id, userId),
  ];
  await c.env.DB.batch(stmts);
  return c.json({ deleted: true, photos_deleted: scan.photos.length });
});

// POST /api/coach/scans/:id/save → keeps the result past 30 days (photos are only kept if sent with save: true)
coach.post("/api/coach/scans/:id/save", async (c) => {
  const scan = await ownScan(c);
  await c.env.DB.prepare("UPDATE scans SET saved = 1, updated_at = ? WHERE id = ?").bind(nowIso(), scan.id).run();
  return c.json({ scan: scanOut({ ...scan, saved: 1 }) });
});

// ------------------------------------------------------------------ voice

coach.get("/api/coach/voice/prompt", (c) => {
  const p = VOICE_PROMPTS[crypto.getRandomValues(new Uint32Array(1))[0]! % VOICE_PROMPTS.length]!;
  return c.json({ key: p.key, text: p.text, seconds: p.seconds, category: p.category });
});

// POST /api/coach/voice { prompt_key, transcript, duration_s }
coach.post("/api/coach/voice", async (c) => {
  const input = await body(
    c,
    z
      .object({
        prompt_key: z.string().min(1).max(40),
        transcript: z.string().trim().min(1, "The transcript is empty.").max(6000),
        duration_s: z.number().int().min(1).max(300),
      })
      .strict(),
  );
  const prompt = VOICE_PROMPTS.find((p) => p.key === input.prompt_key);
  if (!prompt) return fail(c, "validation_failed", "Unknown prompt_key.");
  const u = await userCtx(c.env, c.get("userId"));
  const f = countFillers(input.transcript);
  const v = { prompt: prompt.text, transcript: input.transcript, duration_s: input.duration_s, pace_wpm: paceWpm(input.transcript, input.duration_s), filler_count: f.filler_count, fillers: f.fillers };
  const res = await withQuota(c, u, "voice", () =>
    callText(c.env, {
      purpose: "voice",
      userId: u.id,
      system: VOICE_SYSTEM,
      messages: [{ role: "user", content: voiceUserMessage(v) }],
      json_schema: { name: "voice_feedback", schema: voiceJsonSchema },
      validate: zv(voiceModelSchema),
      max_tokens: VOICE_MAX_TOKENS,
      // Measured Phase 6: 5-12 s → 3.5-6.7 s, 6/6 valid.
      prefill_reasoning: PREFILL,
    }),
  );
  const result = voiceFinalize(res.value, v);
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO voice_sessions (id, user_id, prompt_key, prompt_text, transcript, duration_s, result, model, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, u.id, prompt.key, prompt.text, input.transcript, input.duration_s, JSON.stringify(result), res.model, now, now)
    .run();
  return c.json({ session_id: id, result, transcript: input.transcript, ms: res.ms });
});

coach.get("/api/coach/voice", async (c) => {
  const { limit, cursor = null } = query(c, z.object({ limit: q.limit(20, 50), cursor: q.cursor() }));
  const r = await c.env.DB.prepare(
    `SELECT id, prompt_key, prompt_text, transcript, duration_s, result, model, created_at FROM voice_sessions
      WHERE user_id = ?1 AND (?2 IS NULL OR id < ?2) ORDER BY id DESC LIMIT ?3`,
  )
    .bind(c.get("userId"), cursor, limit + 1)
    .all<{ id: string; prompt_key: string; prompt_text: string; transcript: string; duration_s: number; result: string; model: string; created_at: string }>();
  const rows = r.results.slice(0, limit);
  return c.json({
    items: rows.map((x) => ({ ...x, result: JSON.parse(x.result) })),
    next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null,
  });
});

// ------------------------------------------------------------------ chat

interface ThreadRow {
  id: string;
  title: string | null;
  last_message_at: string | null;
  created_at: string;
}

coach.post("/api/coach/threads", async (c) => {
  const input = await body(c, z.object({ title: z.string().trim().min(1).max(80).optional() }).strict()).catch((err) => {
    // An empty body is fine here.
    if (err instanceof ApiError && err.message === "The body must be JSON.") return {} as { title?: string };
    throw err;
  });
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare("INSERT INTO coach_threads (id, user_id, title, last_message_at, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)")
    .bind(id, c.get("userId"), input.title ?? null, now, now)
    .run();
  return c.json({ thread: { id, title: input.title ?? null, last_message_at: null, created_at: now } }, 201);
});

coach.get("/api/coach/threads", async (c) => {
  const { limit } = query(c, z.object({ limit: q.limit(20, 50) }));
  const r = await c.env.DB.prepare(
    "SELECT id, title, last_message_at, created_at FROM coach_threads WHERE user_id = ? ORDER BY COALESCE(last_message_at, created_at) DESC LIMIT ?",
  )
    .bind(c.get("userId"), limit)
    .all<ThreadRow>();
  return c.json({ items: r.results });
});

async function ownThread(c: C): Promise<ThreadRow> {
  const t = await c.env.DB.prepare("SELECT id, title, last_message_at, created_at FROM coach_threads WHERE id = ? AND user_id = ?")
    .bind(c.req.param("id"), c.get("userId"))
    .first<ThreadRow>();
  if (!t) throw new ApiError("not_found", "No such thread.");
  return t;
}

// GET /api/coach/threads/:id/messages?limit=&cursor= → oldest first; cursor pages forward
coach.get("/api/coach/threads/:id/messages", async (c) => {
  const t = await ownThread(c);
  const { limit, cursor = null } = query(c, z.object({ limit: q.limit(50, 200), cursor: q.cursor() }));
  const r = await c.env.DB.prepare(
    "SELECT id, role, content, tokens, created_at FROM coach_messages WHERE thread_id = ?1 AND (?2 IS NULL OR id > ?2) ORDER BY id ASC LIMIT ?3",
  )
    .bind(t.id, cursor, limit + 1)
    .all<{ id: string; role: string; content: string; tokens: number | null; created_at: string }>();
  const rows = r.results.slice(0, limit);
  return c.json({ thread: t, items: rows, next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null });
});

// POST /api/coach/threads/:id/messages { content } → text/event-stream: delta… done
coach.post("/api/coach/threads/:id/messages", async (c) => {
  const input = await body(c, z.object({ content: z.string().trim().min(1).max(2000) }).strict());
  const t = await ownThread(c);
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const today = todayFor(u);
  await takeQuota(env, u.id, "chat", today, u.timezone);

  const userMsgId = ulid();
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO coach_messages (id, thread_id, user_id, role, content, tokens, created_at, updated_at) VALUES (?, ?, ?, 'user', ?, NULL, ?, ?)").bind(
      userMsgId,
      t.id,
      u.id,
      input.content,
      now,
      now,
    ),
    env.DB.prepare("UPDATE coach_threads SET title = COALESCE(title, ?), last_message_at = ?, updated_at = ? WHERE id = ?").bind(threadTitle(input.content), now, now, t.id),
  ]);

  const [ctx, hist] = await Promise.all([
    coachContext(env, u.id),
    env.DB.prepare("SELECT role, content FROM coach_messages WHERE thread_id = ? ORDER BY id DESC LIMIT ?").bind(t.id, CHAT_HISTORY).all<{ role: "user" | "assistant"; content: string }>(),
  ]);
  const messages: ChatMessage[] = hist.results.reverse().map((m) => ({ role: m.role, content: m.content }));

  try {
    return await streamText(
      env,
      { purpose: "chat", userId: u.id, system: coachSystem(ctx), messages, max_tokens: CHAT_MAX_TOKENS, prefill_reasoning: PREFILL },
      {
        waitUntil: (p) => c.executionCtx.waitUntil(p),
        onEnd: async (end) => {
          if (!end.ok) {
            await refundQuota(env, u.id, "chat", today);
            return {};
          }
          const id = ulid();
          const at = nowIso();
          await env.DB.batch([
            env.DB.prepare("INSERT INTO coach_messages (id, thread_id, user_id, role, content, tokens, created_at, updated_at) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)").bind(
              id,
              t.id,
              u.id,
              end.content,
              end.completion_tokens,
              at,
              at,
            ),
            env.DB.prepare("UPDATE coach_threads SET last_message_at = ?, updated_at = ? WHERE id = ?").bind(at, at, t.id),
          ]);
          return { message_id: id, user_message_id: userMsgId, thread_id: t.id };
        },
      },
    );
  } catch (err) {
    // Nothing was said: take the question back out and give the message back.
    await env.DB.prepare("DELETE FROM coach_messages WHERE id = ?").bind(userMsgId).run();
    await refundQuota(env, u.id, "chat", today);
    throw err;
  }
});

coach.get("/api/coach/suggestions", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  return c.json({ items: suggestions(u.goals) });
});

// ------------------------------------------------------------------ recipes

// POST /api/coach/recipes { ingredients, goal, image? }
coach.post("/api/coach/recipes", async (c) => {
  const input = await body(c, z.object({ ingredients: z.string().trim().max(1000).default(""), goal: z.enum(RECIPE_GOALS), image: image.optional() }).strict());
  if (!input.ingredients && !input.image) return fail(c, "validation_failed", "Send your ingredients as text or a photo.");
  const img = input.image ? readImage(input.image, "image") : null;
  const u = await userCtx(c.env, c.get("userId"));
  const { res, seen } = await withQuota(c, u, "recipe", async () => {
    let seen: string[] = [];
    if (img) {
      await moderate(c.env, u.id, "recipe", img);
      const list = await callVision(c.env, {
        purpose: "recipe_ingredients",
        userId: u.id,
        system: INGREDIENTS_SYSTEM,
        text: INGREDIENTS_USER,
        images: [img],
        json_schema: { name: "ingredients", schema: ingredientsJsonSchema },
        validate: zv(ingredientsSchema),
        max_tokens: INGREDIENTS_MAX_TOKENS,
      });
      seen = list.value.ingredients.slice(0, MAX_SEEN_INGREDIENTS);
    }
    const all = [input.ingredients, seen.join(", ")].filter(Boolean).join(", ");
    // Three small calls at once (one style each): the slowest sets the time, not the sum.
    const parts = await Promise.all(
      RECIPE_STYLES.map((style) =>
        callText(c.env, {
          purpose: "recipes",
          userId: u.id,
          system: RECIPES_SYSTEM,
          messages: [{ role: "user", content: recipesUserMessage(all, input.goal, style) }],
          json_schema: { name: "recipe", schema: recipeJsonSchema },
          validate: (v) => zv(recipeModelSchema)(normalizeRecipe(v)),
          max_tokens: RECIPES_MAX_TOKENS,
          timeout_ms: RECIPES_TIMEOUT_MS,
          prefill_reasoning: RECIPES_PREFILL,
        }),
      ),
    );
    const res = { value: recipesModelSchema.parse({ recipes: parts.map((p) => p.value) }), ms: Math.max(...parts.map((p) => p.ms)) };
    return { res, seen };
  });
  const result = recipesFinalize(res.value);
  const id = ulid();
  const now = nowIso();
  const ingredients = [input.ingredients, seen.join(", ")].filter(Boolean).join(", ");
  await c.env.DB.prepare("INSERT INTO recipes (id, user_id, ingredients, goal, result, saved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)")
    .bind(id, u.id, ingredients.slice(0, 2000), input.goal, JSON.stringify(result), now, now)
    .run();
  return c.json({ recipe_id: id, result, ingredients_seen: seen, ms: res.ms });
});

coach.post("/api/coach/recipes/:id/save", async (c) => {
  const r = await c.env.DB.prepare("UPDATE recipes SET saved = 1, updated_at = ? WHERE id = ? AND user_id = ? RETURNING id")
    .bind(nowIso(), c.req.param("id"), c.get("userId"))
    .first();
  if (!r) return fail(c, "not_found", "No such recipe.");
  return c.json({ recipe_id: c.req.param("id"), saved: true });
});

coach.get("/api/coach/recipes", async (c) => {
  const { saved: savedQ, limit, cursor = null } = query(
    c,
    z.object({ saved: z.enum(["1", "0"], { errorMap: () => ({ message: "saved must be 1 or 0." }) }).optional(), limit: q.limit(20, 50), cursor: q.cursor() }),
  );
  const r = await c.env.DB.prepare(
    `SELECT id, ingredients, goal, result, saved, created_at FROM recipes
      WHERE user_id = ?1 AND (?2 IS NULL OR saved = ?2) AND (?3 IS NULL OR id < ?3) ORDER BY id DESC LIMIT ?4`,
  )
    .bind(c.get("userId"), savedQ === undefined ? null : Number(savedQ), cursor, limit + 1)
    .all<{ id: string; ingredients: string; goal: string; result: string; saved: number; created_at: string }>();
  const rows = r.results.slice(0, limit);
  return c.json({
    items: rows.map((x) => ({ id: x.id, ingredients: x.ingredients, goal: x.goal, saved: x.saved === 1, created_at: x.created_at, result: JSON.parse(x.result) })),
    next_cursor: r.results.length > limit ? rows[rows.length - 1]!.id : null,
  });
});

// ------------------------------------------------------------------ usage

coach.get("/api/usage", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const today = todayFor(u);
  const r = await c.env.DB.prepare("SELECT metric, count FROM usage_counters WHERE user_id = ? AND date = ?").bind(u.id, today).all<{ metric: string; count: number }>();
  const used = new Map(r.results.map((x) => [x.metric, x.count]));
  const { limits } = await allLimits(c.env);
  const items: Record<string, { used: number; limit: number; left: number }> = {};
  for (const m of METRICS) {
    const n = used.get(m) ?? 0;
    items[m] = { used: n, limit: limits[m], left: Math.max(0, limits[m] - n) };
  }
  return c.json({ date: today, usage: items });
});
