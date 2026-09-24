import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { requireAuth } from "../lib/auth";
import { hashPassword, hmacHex, randomToken, safeEqual, verifyPassword } from "../lib/crypto";
import { takeEmailLink } from "../lib/ratelimit";
import { sendEmail } from "../lib/email";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { clearSessionCookie, createSession, tokenHash } from "../lib/session";
import { inviteOnly } from "../lib/settings";
import { createUser, loadProfile, publicUser, userById } from "../lib/users";
import { body } from "../lib/validate";
import { makeFriends } from "../lib/friends";
import { pendingAnswers, upsertAnswersStmt } from "../lib/quiz-answers";

export const auth = new Hono<AppEnv>();

const MAGIC_LINK_MINUTES = 15;

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const inviteCode = z
  .string()
  .trim()
  .max(64)
  .transform((s) => s.toUpperCase())
  .optional();

/** A code that can still be used: exists, not switched off, not expired, not used up. */
const VALID_CODE_SQL = `code = ? AND disabled = 0 AND (max_uses IS NULL OR uses < max_uses)
                        AND (expires_at IS NULL OR expires_at > ?)`;

function wantsJson(accept: string | undefined): boolean {
  return (accept ?? "").toLowerCase().includes("application/json");
}

// POST /api/auth/magic-link { email, invite_code?, quiz_answers? } → { sent: true }
// Phase A (R8): quiz answers (same per-step checks as PUT /api/quiz/answers, at most
// 8 KB) travel on the link and are saved when it is opened, on whatever device.
const magicLinkBody = z.object({ email, invite_code: inviteCode, quiz_answers: pendingAnswers.optional() }).strict();
auth.post("/api/auth/magic-link", async (c) => {
  const input = await body(c, magicLinkBody);
  const env = c.env;
  const now = nowIso();
  const code = input.invite_code || null;

  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(input.email).first();
  if (!existing && (await inviteOnly(env))) {
    const ok = code
      ? await env.DB.prepare(`SELECT id FROM invite_codes WHERE ${VALID_CODE_SQL}`).bind(code, now).first()
      : null;
    if (!ok) return fail(c, "invite_required", "Sign-up needs a valid invite code right now.");
  }

  // Test Worker only: the link comes back in the body instead of by email.
  const bypassHeader = c.req.header("x-test-bypass");
  const bypass = !!(env.TEST_MAGIC_BYPASS && bypassHeader && safeEqual(bypassHeader, env.TEST_MAGIC_BYPASS));
  // BH-12: at most 3 sign-in emails per address in 15 minutes (a link that comes back
  // in the body on the test Worker sends no mail and is not counted).
  if (!bypass) {
    const lim = await takeEmailLink(env.DB, (await hmacHex(env.SESSION_SECRET, `ml-email:${input.email}`)).slice(0, 32));
    if (!lim.ok) {
      const res = fail(c, "rate_limited", "Too many sign-in emails to this address. Wait a few minutes and try again.", { retry_after_seconds: lim.retryAfter });
      res.headers.set("Retry-After", String(lim.retryAfter));
      return res;
    }
  }

  const token = randomToken();
  const expires = new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000).toISOString();
  await env.DB.prepare(
    `INSERT INTO magic_links (id, email, token_hash, expires_at, used_at, invite_code, pending_answers, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
  )
    .bind(ulid(), input.email, await tokenHash(env, "ml", token), expires, code, input.quiz_answers ? JSON.stringify(input.quiz_answers) : null, now, now)
    .run();

  const verifyUrl = `${env.APP_ORIGIN}/api/auth/verify?token=${token}`;

  if (bypass) return c.json({ sent: true, verify_url: verifyUrl });

  const sent = await sendEmail(
    env,
    input.email,
    "Your sign-in link",
    `Tap this link to sign in to Confidence. It works once and expires in ${MAGIC_LINK_MINUTES} minutes.\n\n${verifyUrl}\n\nIf you did not ask for this, ignore this email.`,
  );
  if (!sent.ok && !sent.skipped) return fail(c, "email_failed", "Could not send the email. Try again in a minute.");
  return c.json({ sent: true });
});

// GET /api/auth/verify?token= → session (cookie + redirect, or JSON)
const verifyQuery = z.object({ token: z.string().min(20).max(200) });

auth.get("/api/auth/verify", async (c) => {
  const env = c.env;
  const json = wantsJson(c.req.header("accept"));
  const bad = (code: "invalid_link" | "invite_required", message: string) =>
    json ? fail(c, code, message) : c.redirect(`${env.APP_ORIGIN}/?signed_in=0&error=${code}`, 302);

  const parsed = verifyQuery.safeParse(c.req.query());
  if (!parsed.success) return bad("invalid_link", "This sign-in link is not valid.");
  const now = nowIso();

  // Single use: the UPDATE only matches an unused, unexpired link.
  const link = await env.DB.prepare(
    `UPDATE magic_links SET used_at = ?, updated_at = ?
      WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
      RETURNING id, email, invite_code, pending_answers`,
  )
    .bind(now, now, await tokenHash(env, "ml", parsed.data.token), now)
    .first<{ id: string; email: string; invite_code: string | null; pending_answers: string | null }>();
  if (!link) return bad("invalid_link", "This sign-in link has expired or was already used. Ask for a new one.");

  let user = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(link.email).first<{ id: string }>();
  if (!user) {
    let used: string | null = null;
    let owner: string | null = null;
    if (link.invite_code) {
      const r = await env.DB.prepare(
        `UPDATE invite_codes SET uses = uses + 1, updated_at = ? WHERE ${VALID_CODE_SQL} RETURNING code, owner_user_id`,
      )
        .bind(now, link.invite_code, now)
        .first<{ code: string; owner_user_id: string | null }>();
      used = r?.code ?? null;
      owner = r?.owner_user_id ?? null;
    }
    if (!used && (await inviteOnly(env))) {
      return bad("invite_required", "That invite code is no longer valid. Ask for a new one.");
    }
    user = { id: await createUser(env, link.email, used) };
    // §4.12: a friend's invite code makes the two of you friends straight away.
    if (owner) await makeFriends(env, user.id, owner);
  }

  // R8: answers that came with the link are saved for a user who has no score yet
  // (never over a finished quiz). quiz/complete is NOT run here: it needs the 18+ step.
  if (link.pending_answers) await applyPendingAnswers(env, user.id, link.id, link.pending_answers);

  const token = await createSession(c, user.id);
  if (!json) return c.redirect(`${env.APP_ORIGIN}/?signed_in=1`, 302);
  const u = await userById(env, user.id);
  return c.json({ session_token: token, user: publicUser(u!) });
});

// POST /api/auth/login { email, password } → session
const DUMMY_HASH = "pbkdf2-sha256$100000$00000000000000000000000000000000$" + "0".repeat(64);

auth.post("/api/auth/login", async (c) => {
  const input = await body(c, z.object({ email, password: z.string().min(1).max(200) }).strict());
  const row = await c.env.DB.prepare(
    "SELECT id, password_hash FROM users WHERE email = ? AND deleted_at IS NULL",
  )
    .bind(input.email)
    .first<{ id: string; password_hash: string | null }>();
  // Same work whether or not the account exists.
  const ok = await verifyPassword(input.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !row.password_hash || !ok) return fail(c, "invalid_login", "Email or password is wrong.");
  const token = await createSession(c, row.id);
  const u = await userById(c.env, row.id);
  return c.json({ session_token: token, user: publicUser(u!) });
});

// Everything below needs a session.
auth.use("/api/auth/password", requireAuth);
auth.use("/api/auth/logout", requireAuth);
auth.use("/api/auth/logout-all", requireAuth);
auth.use("/api/auth/me", requireAuth);
auth.use("/api/auth/confirm-age", requireAuth);

// POST /api/auth/password { password }
auth.post("/api/auth/password", async (c) => {
  const input = await body(
    c,
    z.object({ password: z.string().min(8, "Use at least 8 characters.").max(200) }).strict(),
  );
  const hash = await hashPassword(input.password);
  await c.env.DB.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?")
    .bind(hash, nowIso(), c.get("userId"))
    .run();
  return c.json({ ok: true });
});

auth.post("/api/auth/logout", async (c) => {
  await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(c.get("sessionId")).run();
  clearSessionCookie(c);
  return c.json({ ok: true });
});

auth.post("/api/auth/logout-all", async (c) => {
  const r = await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(c.get("userId")).run();
  clearSessionCookie(c);
  return c.json({ ok: true, sessions_ended: r.meta.changes ?? 0 });
});

auth.get("/api/auth/me", async (c) => {
  const userId = c.get("userId");
  const [profile, answers] = await Promise.all([
    loadProfile(c.env, userId),
    c.env.DB.prepare("SELECT EXISTS (SELECT 1 FROM quiz_answers WHERE user_id = ?) AS has").bind(userId).first<{ has: number }>(),
  ]);
  // R8 / FULL-BUILD §1.5: the shell decides /app, "save the plan" or /start from this.
  const onboarding = { has_answers: answers?.has === 1, has_score: profile?.confidence_score !== null && profile?.confidence_score !== undefined };
  return c.json({ user: publicUser(c.get("user")), profile, onboarding });
});

/** Copies a link's pending answers into quiz_answers unless the user already has a score; clears them from the link row. */
async function applyPendingAnswers(env: AppEnv["Bindings"], userId: string, linkId: string, raw: string): Promise<void> {
  const clear = env.DB.prepare("UPDATE magic_links SET pending_answers = NULL WHERE id = ?").bind(linkId);
  const scored = await env.DB.prepare("SELECT confidence_score FROM profiles WHERE user_id = ?").bind(userId).first<{ confidence_score: number | null }>();
  let answers: Record<string, unknown> | null = null;
  if (scored?.confidence_score === null || scored?.confidence_score === undefined) {
    const parsed = pendingAnswers.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
    if (parsed.success) answers = parsed.data;
  }
  const upsert = answers ? upsertAnswersStmt(env, userId, answers) : null;
  await env.DB.batch(upsert ? [upsert, clear] : [clear]);
}

auth.post("/api/auth/confirm-age", async (c) => {
  await body(c, z.object({ confirmed: z.literal(true, { errorMap: () => ({ message: "Must be true." }) }) }).strict());
  const now = nowIso();
  const r = await c.env.DB.prepare(
    `UPDATE users SET age_confirmed_at = COALESCE(age_confirmed_at, ?), updated_at = ? WHERE id = ?
     RETURNING age_confirmed_at`,
  )
    .bind(now, now, c.get("userId"))
    .first<{ age_confirmed_at: string }>();
  if (!r) throw new ApiError("not_found", "No such user.");
  return c.json({ age_confirmed: true, age_confirmed_at: r.age_confirmed_at });
});

