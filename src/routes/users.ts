import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { requireAuth } from "../lib/auth";
import { hmacHex } from "../lib/crypto";
import { existingTables, USER_TABLES, userWhere } from "../lib/db";
import { signPhotoLink } from "../lib/signed";
import { sendEmail } from "../lib/email";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { blobSql, checkImage, decodeBase64Image, MAX_AVATAR_BYTES, readPhotoBytes, tooLarge } from "../lib/photos";
import { clearSessionCookie } from "../lib/session";
import { DEFAULT_TIMEZONE, GOALS, isValidTimezone, loadProfile } from "../lib/users";
import { localDate } from "../lib/dates";
import { body } from "../lib/validate";

export const users = new Hono<AppEnv>();

users.use("/api/profile", requireAuth);
users.use("/api/profile/*", requireAuth);
users.use("/api/export", requireAuth);
users.use("/api/account", requireAuth);

// ---------------------------------------------------------------- profile

users.get("/api/profile", async (c) => {
  return c.json({ profile: await loadProfile(c.env, c.get("userId")) });
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, 24-hour.");

const profilePatch = z
  .object({
    name: z.string().trim().min(1).max(60).nullable(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,20}$/, "3–20 letters, numbers or underscores."),
    goals: z.array(z.enum(GOALS)).max(4),
    units: z.enum(["metric", "imperial"]),
    height_cm: z.number().min(50).max(260).nullable(),
    weight_kg: z.number().min(20).max(400).nullable(),
    timezone: z.string().min(1).max(64).refine(isValidTimezone, "Unknown timezone."),
    notify_morning: hhmm,
    notify_evening: hhmm,
    muted: z.boolean(),
    notify_streak_risk: z.boolean(),
    notify_plan_ready: z.boolean(),
    minutes_per_day: z.number().int().min(5).max(240).nullable(),
  })
  .partial()
  .strict();

users.patch("/api/profile", async (c) => {
  const input = await body(c, profilePatch);
  const env = c.env;
  const userId = c.get("userId");
  const now = nowIso();

  if (input.username !== undefined) {
    const taken = await env.DB.prepare("SELECT id FROM users WHERE username = ? AND id != ?")
      .bind(input.username, userId)
      .first();
    if (taken) return fail(c, "username_taken", "That username is taken.");
  }

  const userSets: string[] = [];
  const userArgs: unknown[] = [];
  if (input.username !== undefined) (userSets.push("username = ?"), userArgs.push(input.username));
  if (input.timezone !== undefined) (userSets.push("timezone = ?"), userArgs.push(input.timezone));

  const profSets: string[] = [];
  const profArgs: unknown[] = [];
  const plain = ["name", "units", "height_cm", "weight_kg", "notify_morning", "notify_evening", "minutes_per_day"] as const;
  for (const k of plain) {
    if (input[k] !== undefined) (profSets.push(`${k} = ?`), profArgs.push(input[k]));
  }
  if (input.goals !== undefined) (profSets.push("goals = ?"), profArgs.push(JSON.stringify([...new Set(input.goals)])));
  if (input.muted !== undefined) (profSets.push("muted = ?"), profArgs.push(input.muted ? 1 : 0));
  for (const k of ["notify_streak_risk", "notify_plan_ready"] as const) {
    if (input[k] !== undefined) (profSets.push(`${k} = ?`), profArgs.push(input[k] ? 1 : 0));
  }

  const stmts: D1PreparedStatement[] = [];
  // R1-6: the daily limits (scans, chat, voice, recipes, plan changes) count per local day.
  // A new time zone that moves the local day to another date carries today's counts to that
  // date (the higher count wins), so changing zones never hands out a fresh day of uses.
  if (input.timezone !== undefined) {
    const cur = await env.DB.prepare("SELECT timezone FROM users WHERE id = ?").bind(userId).first<{ timezone: string | null }>();
    const from = localDate(cur?.timezone || DEFAULT_TIMEZONE);
    const to = localDate(input.timezone);
    if (from !== to) {
      stmts.push(
        env.DB.prepare(
          `INSERT INTO usage_counters (id, user_id, date, metric, count, created_at, updated_at)
           SELECT upper(hex(randomblob(13))), user_id, ?1, metric, count, ?2, ?2 FROM usage_counters WHERE user_id = ?3 AND date = ?4 AND count > 0
           ON CONFLICT(user_id, date, metric) DO UPDATE SET count = MAX(usage_counters.count, excluded.count), updated_at = excluded.updated_at`,
        ).bind(to, now, userId, from),
      );
    }
  }
  if (userSets.length) {
    stmts.push(
      env.DB.prepare(`UPDATE users SET ${userSets.join(", ")}, updated_at = ? WHERE id = ?`).bind(
        ...userArgs,
        now,
        userId,
      ),
    );
  }
  if (profSets.length) {
    stmts.push(
      env.DB.prepare(`UPDATE profiles SET ${profSets.join(", ")}, updated_at = ? WHERE user_id = ?`).bind(
        ...profArgs,
        now,
        userId,
      ),
    );
  }
  if (stmts.length) {
    try {
      await env.DB.batch(stmts);
    } catch (err) {
      if (String(err).includes("UNIQUE")) return fail(c, "username_taken", "That username is taken.");
      throw err;
    }
  }
  return c.json({ profile: await loadProfile(env, userId) });
});

// ---------------------------------------------------------------- avatar (stored in D1 `photos`)

users.put("/api/profile/avatar", async (c) => {
  const env = c.env;
  const userId = c.get("userId");
  const length = Number(c.req.header("content-length") ?? "0");
  // base64 inflates by 4/3; allow some slack for JSON or multipart framing. R10: avatars ≤ 200 KB.
  if (length > Math.ceil(MAX_AVATAR_BYTES * 1.4) + 4096) tooLarge(MAX_AVATAR_BYTES);

  let bytes: Uint8Array;
  const type = (c.req.header("content-type") ?? "").toLowerCase();
  if (type.startsWith("multipart/form-data")) {
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("image") ?? form?.get("avatar");
    if (!file || typeof file === "string") {
      throw new ApiError("validation_failed", "Send the photo in a form field named `image`.");
    }
    bytes = new Uint8Array(await (file as File).arrayBuffer());
  } else {
    const input = await body(c, z.object({ image: z.string().min(8) }).strict());
    bytes = decodeBase64Image(input.image, MAX_AVATAR_BYTES);
  }
  const mime = checkImage(bytes, MAX_AVATAR_BYTES);

  const id = ulid();
  const now = nowIso();
  const old = await env.DB.prepare("SELECT avatar_key FROM profiles WHERE user_id = ?")
    .bind(userId)
    .first<{ avatar_key: string | null }>();
  const blob = blobSql(bytes);
  const stmts = [
    env.DB.prepare(
      `INSERT INTO photos (id, user_id, kind, mime, bytes, created_at, updated_at) VALUES (?, ?, 'avatar', ?, ${blob.sql}, ?, ?)`,
    ).bind(id, userId, mime, ...blob.args, now, now),
    env.DB.prepare("UPDATE profiles SET avatar_key = ?, updated_at = ? WHERE user_id = ?").bind(id, now, userId),
  ];
  if (old?.avatar_key) {
    stmts.push(env.DB.prepare("DELETE FROM photos WHERE id = ? AND user_id = ?").bind(old.avatar_key, userId));
  }
  await env.DB.batch(stmts);
  return c.json({ avatar_key: id, avatar_url: `/api/profile/avatar?v=${id}`, mime, bytes: bytes.length });
});

users.get("/api/profile/avatar", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT ph.id, ph.mime FROM profiles p JOIN photos ph ON ph.id = p.avatar_key AND ph.user_id = p.user_id
      WHERE p.user_id = ?`,
  )
    .bind(c.get("userId"))
    .first<{ id: string; mime: string }>();
  const bytes = row ? await readPhotoBytes(c.env.DB, row.id, c.get("userId")) : null;
  if (!row || !bytes) return fail(c, "not_found", "No avatar yet.");
  return new Response(bytes, {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=300", "content-length": String(bytes.length) },
  });
});

users.delete("/api/profile/avatar", async (c) => {
  const env = c.env;
  const userId = c.get("userId");
  const now = nowIso();
  const r = await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM photos WHERE user_id = ? AND id = (SELECT avatar_key FROM profiles WHERE user_id = ?)",
    ).bind(userId, userId),
    env.DB.prepare("UPDATE profiles SET avatar_key = NULL, updated_at = ? WHERE user_id = ?").bind(now, userId),
  ]);
  return c.json({ deleted: (r[0]?.meta.changes ?? 0) > 0 });
});

// ---------------------------------------------------------------- export (streamed JSON)

users.get("/api/export", async (c) => {
  const env = c.env;
  const user = c.get("user");
  const present = await existingTables(env.DB);
  const tables = USER_TABLES.filter((t) => present.has(t.table)).reverse(); // users first
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(
          enc.encode(`{"exported_at":${JSON.stringify(nowIso())},"user_id":${JSON.stringify(user.id)},"tables":{`),
        );
        // First page of every table in ONE D1 batch (Phase 6: ~40 separate queries cost ~20 ms CPU),
        // then each table is written out as it is read, page by page.
        const selectPage = (t: (typeof tables)[number], offset: number) =>
          env.DB.prepare(`SELECT ${t.select ?? "*"} FROM ${t.table} WHERE ${userWhere(t, false)} ORDER BY rowid LIMIT ?2 OFFSET ?3`).bind(
            t.by === "email" ? user.email : user.id,
            t.page ?? 200,
            offset,
          );
        const first = await env.DB.batch<Record<string, unknown>>(tables.map((t) => selectPage(t, 0)));
        let firstTable = true;
        for (const [ti, t] of tables.entries()) {
          controller.enqueue(enc.encode(`${firstTable ? "" : ","}${JSON.stringify(t.table)}:[`));
          firstTable = false;
          const page = t.page ?? 200;
          let offset = 0;
          let firstRow = true;
          let rows = first[ti]!.results;
          for (;;) {
            for (const row of rows) {
              for (const col of t.omit ?? []) delete row[col];
              // R12: a photo is listed by id and the URL that serves it; its bytes are never embedded.
              if (t.photoUrls) await photoUrl(env.SESSION_SECRET, row);
              controller.enqueue(enc.encode(`${firstRow ? "" : ","}${JSON.stringify(row)}`));
              firstRow = false;
            }
            if (rows.length < page) break;
            offset += page;
            rows = (await selectPage(t, offset).all<Record<string, unknown>>()).results;
          }
          controller.enqueue(enc.encode("]"));
        }
        controller.enqueue(enc.encode("}}"));
        controller.close();
      } catch (err) {
        console.log(JSON.stringify({ export_error: String(err instanceof Error ? err.message : err) }));
        controller.error(err);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="confidence-export-${nowIso().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
});

/** Sets `url` on an exported photo row (session routes for avatar and scan photos, a 1 h signed link for progress photos). */
async function photoUrl(secret: string, row: Record<string, unknown>): Promise<void> {
  const id = String(row.id);
  let url: string | null = null;
  if (row.kind === "avatar") url = `/api/profile/avatar?v=${id}`;
  else if (row.kind === "scan" && row.scan_id) url = `/api/coach/scans/${String(row.scan_id)}/photos/${id}`;
  else if (row.progress_photo_id) url = (await signPhotoLink(secret, String(row.progress_photo_id))).url;
  delete row.scan_id;
  delete row.progress_photo_id;
  row.url = url;
}

// ---------------------------------------------------------------- delete account

users.delete("/api/account", async (c) => {
  await body(
    c,
    z.object({ confirm: z.literal("DELETE", { errorMap: () => ({ message: 'Send { "confirm": "DELETE" }.' }) }) }).strict(),
  );
  const env = c.env;
  const user = c.get("user");
  const requestedAt = nowIso();
  const present = await existingTables(env.DB);
  const tables = USER_TABLES.filter((t) => present.has(t.table)); // children first, users last

  const deletes = tables.map((t) =>
    env.DB.prepare(`DELETE FROM ${t.table} WHERE ${userWhere(t, true)}`).bind(t.by === "email" ? user.email : user.id),
  );
  // One transaction: every row goes, or none does.
  const results = await env.DB.batch(deletes);
  let rows = 0;
  let photos = 0;
  results.forEach((r, i) => {
    const n = r.meta.changes ?? 0;
    rows += n;
    if (tables[i]!.table === "photos") photos = n;
  });

  const completedAt = nowIso();
  await env.DB.prepare(
    `INSERT INTO deletions (id, user_id_hash, email_hash, requested_at, completed_at, rows_deleted, photos_deleted, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      ulid(),
      await hmacHex(env.SESSION_SECRET, `deleted-user:${user.id}`),
      await hmacHex(env.SESSION_SECRET, `deleted-email:${user.email.toLowerCase()}`),
      requestedAt,
      completedAt,
      rows,
      photos,
      completedAt,
      completedAt,
    )
    .run();

  const mail = sendEmail(
    env,
    user.email,
    "Your Confidence account is deleted",
    "Your Confidence account and everything in it (profile, photos, sessions) has been deleted. " +
      "Nothing is kept. If you did not ask for this, reply to this email.",
  );
  try {
    c.executionCtx.waitUntil(mail);
  } catch {
    await mail;
  }

  clearSessionCookie(c);
  return c.json({ deleted: true, rows_deleted: rows, photos_deleted: photos });
});
