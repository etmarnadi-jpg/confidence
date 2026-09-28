import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { requireAuth } from "../lib/auth";
import { hashPassword, hmacHex, safeEqual, verifyPassword } from "../lib/crypto";
import { countWrongCode, inMinutes, noteGmailLeft, takeEmailLink, takeMailDay, wrongCodePause } from "../lib/ratelimit";
import { sendSignInCode } from "../lib/email";
import { CODE_RULES, codeHash, isTestRequest, knobsFor, newCode, resendWait } from "../lib/signin-code";
import { ApiError, fail } from "../lib/errors";
import { nowIso } from "../lib/ids";
import { clearSessionCookie, createSession } from "../lib/session";
import { AGE_BANDS, ageBandOf, createUser, loadProfile, publicUser, userById } from "../lib/users";
import { body, query } from "../lib/validate";
import { makeFriends } from "../lib/friends";
import { checkBadges } from "../lib/progress";
import { pendingAnswers, upsertAnswersStmt } from "../lib/quiz-answers";

export const auth = new Hono<AppEnv>();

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

/** R2-5: the email's key in the wrong-code count (and BH-12's): a keyed hash, never the address. */
const emailKey = async (secret: string, address: string) => (await hmacHex(secret, `ml-email:${address}`)).slice(0, 32);

/** R2-5: 429 code_locked while an address is paused after 20 wrong codes, saying when to try again. */
function pausedAnswer(c: Parameters<typeof fail>[0], retryAfter: number) {
  const res = fail(c, "code_locked", `Too many wrong codes for this address. Try again ${inMinutes(retryAfter)}.`, { retry_after_seconds: retryAfter, reason: "wrong_codes" });
  res.headers.set("Retry-After", String(retryAfter));
  return res;
}

// Part A (26 Sep 2026): sign in with an emailed 6-digit code. It replaced the magic link
// (its two routes are gone; the old code is in attic/sign-in-link-2026-09-26/). A link
// opened in whatever browser Mail picked, so the session landed in the wrong one on an
// iPhone; a code keeps the person in their tab.

// POST /api/auth/code { email, invite_code?, quiz_answers? } → { sent: true, expires_in_seconds, resend_after_seconds }
// Always the same answer whether or not the address has an account (users is never read
// here). A new code replaces the last one. 60 s between two codes to one address (429
// rate_limited with retry_after_seconds and reason "resend_wait"), at most 3 emails per
// address in 15 minutes (BH-12, reason "email_limit"), and the `auth` bucket (10 a minute
// per IP, no reason). With a reason, a recent code to that address is still good: the page
// goes on to the code screen. invite_code (a friend's code from `/?invite=`) and
// quiz_answers (Phase A R8) ride on the code to the verify, as they rode on the link. Test Worker only (isTestRequest): the code comes back in the body, and the
// x-test-* headers can shorten its life or the wait (src/lib/signin-code.ts knobsFor).
const codeBody = z.object({ email, invite_code: inviteCode, quiz_answers: pendingAnswers.optional() }).strict();
auth.post("/api/auth/code", async (c) => {
  const input = await body(c, codeBody);
  const env = c.env;
  if (!env.CODE_PEPPER) {
    console.log(JSON.stringify({ sign_in_code: "no_pepper" }));
    return fail(c, "email_failed", "Sign-in codes are not working right now. Try again later.");
  }
  const test = isTestRequest(env.TEST_MAGIC_BYPASS, c.req.header("x-test-bypass"));
  const knobs = knobsFor(test, c.req.raw.headers);
  const now = Date.now();
  const tooSoon = (wait: number) => {
    const res = fail(c, "rate_limited", `Wait ${wait} seconds, then ask for a new code.`, { retry_after_seconds: wait, reason: "resend_wait" });
    res.headers.set("Retry-After", String(wait));
    return res;
  };

  // R2-5: an address paused after 20 wrong codes gets no new code (and no email) until the
  // hour is over; checked first, so a paused address spends none of the allowances below.
  const who = await emailKey(env.SESSION_SECRET, input.email);
  const pause = await wrongCodePause(env.DB, who, now);
  if (pause.paused) return pausedAnswer(c, pause.retryAfter);

  // 60 s between two codes (checked before BH-12, so a double tap spends no email).
  const last = await env.DB.prepare("SELECT sent_at FROM sign_in_codes WHERE email = ?").bind(input.email).first<{ sent_at: string }>();
  const wait = resendWait(last?.sent_at, knobs.resendAfterS, now);
  if (wait > 0) return tooSoon(wait);

  // BH-12: at most 3 sign-in emails per address in any 15 minutes (R1-10: a sliding window;
  // a test code that comes back in the body sends no mail and is not counted, unless
  // x-test-count-email: 1).
  if (knobs.countEmail) {
    const lim = await takeEmailLink(env.DB, who, now);
    if (!lim.ok) {
      const res = fail(c, "rate_limited", "Too many sign-in emails to this address. Wait a few minutes and try again.", { retry_after_seconds: lim.retryAfter, reason: "email_limit" });
      res.headers.set("Retry-After", String(lim.retryAfter));
      return res;
    }
  }

  // R1-2: the day's sign-in emails, from this connection and for the whole app (the Gmail
  // script may send 100 a day; one person must not use them up for everyone). R2-4: and
  // at most 4 an hour from one connection. Plain words that say when to try again, and no
  // "slow down" wait on the page.
  // The test Worker sends no mail at all: there only a test request that asks for it
  // (x-test-mail-caps) is counted, in counters of its own; the live Worker counts every send.
  const mailCaps = env.TEST_MAGIC_BYPASS && !test ? null : knobs.mailCaps;
  if (mailCaps) {
    const day = await takeMailDay(env.DB, c.req.header("cf-connecting-ip") ?? "unknown", mailCaps, now);
    if (!day.ok) {
      console.log(JSON.stringify({ sign_in_code: "day_limit", reason: day.reason }));
      const text =
        day.reason === "connection_hour"
          ? `Too many sign-in emails from this connection this hour. Try again ${inMinutes(day.retryAfter)}.`
          : day.reason === "connection"
            ? "Too many sign-in emails from this connection today. Try again tomorrow."
            : "We have sent all the sign-in emails we can for today. Try again tomorrow.";
      const res = fail(c, "email_day_limit", text, { retry_after_seconds: day.retryAfter, reason: day.reason });
      res.headers.set("Retry-After", String(day.retryAfter));
      return res;
    }
  }

  const code = newCode();
  const sentAt = new Date(now).toISOString();
  const expires = new Date(now + knobs.ttlS * 1000).toISOString();
  const gapStart = new Date(now - knobs.resendAfterS * 1000).toISOString();
  // One row per address; the WHERE on the update keeps the 60 s rule when two sends race.
  // A new code asked for without answers or an invite (for example from /signin on another
  // device) keeps the ones the last code carried, so they are not lost.
  const put = await env.DB.prepare(
    `INSERT INTO sign_in_codes (email, code_hash, attempts, sent_at, expires_at, invite_code, pending_answers)
     VALUES (?, ?, 0, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0, sent_at = excluded.sent_at,
       expires_at = excluded.expires_at, invite_code = COALESCE(excluded.invite_code, sign_in_codes.invite_code),
       pending_answers = COALESCE(excluded.pending_answers, sign_in_codes.pending_answers)
     WHERE sign_in_codes.sent_at <= ?
     RETURNING email`,
  )
    .bind(
      input.email,
      await codeHash(env.CODE_PEPPER, input.email, code),
      sentAt,
      expires,
      input.invite_code || null,
      input.quiz_answers ? JSON.stringify(input.quiz_answers) : null,
      gapStart,
    )
    .first<{ email: string }>();
  if (!put) return tooSoon(knobs.resendAfterS);

  const answer = { sent: true, expires_in_seconds: knobs.ttlS, resend_after_seconds: knobs.resendAfterS };
  if (test) return c.json({ ...answer, code });

  const sent = await sendSignInCode(env, input.email, code);
  // R1-2: the Gmail script's own count of what it may still send today wins over ours.
  if (sent.ok && sent.left !== undefined && mailCaps) await noteGmailLeft(env.DB, sent.left, mailCaps, now);
  if (!sent.ok && !sent.skipped) {
    // Nothing arrived: lift the 60 s wait so the person can ask again at once (the row and
    // the answers it carries stay; nobody knows this code).
    await env.DB.prepare("UPDATE sign_in_codes SET sent_at = ? WHERE email = ? AND sent_at = ?").bind(new Date(0).toISOString(), input.email, sentAt).run();
    return fail(c, "email_failed", "Could not send the email. Try again in a minute.");
  }
  return c.json(answer);
});

// POST /api/auth/code/verify { email, code } → { session_token, user } + the `sid` cookie
// The code is checked in constant time against the stored hash. Right: the code row is
// deleted (single use), then the existing user is signed in, or a new one is made (with
// the friend invite and the quiz answers the code carried, exactly as the link's verify
// did). Wrong: 400 code_wrong with tries_left; the 5th wrong try kills the code (400
// code_used_up). No code, or past its 15 minutes: 400 code_expired.
const verifyBody = z
  .object({
    email,
    code: z
      .string()
      .max(20)
      .transform((s) => s.replace(/\s+/g, ""))
      .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from the email.")),
  })
  .strict();
auth.post("/api/auth/code/verify", async (c) => {
  const input = await body(c, verifyBody);
  const env = c.env;
  if (!env.CODE_PEPPER) return fail(c, "code_expired", "That code has expired. Send a new one.");
  const nowIso0 = nowIso();
  const expired = () => fail(c, "code_expired", "That code has expired. Send a new one.");
  const usedUp = () => fail(c, "code_used_up", "Too many wrong tries. Send a new code.", { tries_left: 0 });

  // R1-11 / R2-5: after 20 wrong codes for an address (across every code sent to it) no
  // code is checked for 1 hour, the right one included; then the count starts again.
  const who = await emailKey(env.SESSION_SECRET, input.email);
  const pause = await wrongCodePause(env.DB, who);
  if (pause.paused) return pausedAnswer(c, pause.retryAfter);

  const hash = await codeHash(env.CODE_PEPPER, input.email, input.code);
  const row = await env.DB.prepare("SELECT code_hash, attempts, expires_at FROM sign_in_codes WHERE email = ?")
    .bind(input.email)
    .first<{ code_hash: string; attempts: number; expires_at: string }>();
  if (!row || row.expires_at <= nowIso0) return expired();
  if (row.attempts >= CODE_RULES.maxTries) return usedUp();

  if (!safeEqual(hash, row.code_hash)) {
    await countWrongCode(env.DB, who);
    // Counted on this code only (a new code sent meanwhile starts from 0).
    const r = await env.DB.prepare(
      `UPDATE sign_in_codes SET attempts = attempts + 1
        WHERE email = ? AND code_hash = ? AND attempts < ? RETURNING attempts`,
    )
      .bind(input.email, row.code_hash, CODE_RULES.maxTries)
      .first<{ attempts: number }>();
    const left = CODE_RULES.maxTries - (r?.attempts ?? CODE_RULES.maxTries);
    if (left <= 0) return usedUp();
    return fail(c, "code_wrong", `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.`, { tries_left: left });
  }

  // Single use: only one request can delete the row.
  const taken = await env.DB.prepare(
    `DELETE FROM sign_in_codes WHERE email = ? AND code_hash = ? AND attempts < ? AND expires_at > ?
     RETURNING invite_code, pending_answers`,
  )
    .bind(input.email, hash, CODE_RULES.maxTries, nowIso0)
    .first<{ invite_code: string | null; pending_answers: string | null }>();
  if (!taken) return expired();

  const now = nowIso();
  let user = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(input.email).first<{ id: string }>();
  if (!user) {
    let used: string | null = null;
    let owner: string | null = null;
    if (taken.invite_code) {
      const r = await env.DB.prepare(
        `UPDATE invite_codes SET uses = uses + 1, updated_at = ? WHERE ${VALID_CODE_SQL} RETURNING code, owner_user_id`,
      )
        .bind(now, taken.invite_code, now)
        .first<{ code: string; owner_user_id: string | null }>();
      used = r?.code ?? null;
      owner = r?.owner_user_id ?? null;
    }
    user = { id: await createUser(env, input.email, used) };
    // §4.12: a friend's invite code makes the two of you friends straight away.
    // R1-25: both badge checks run now (as POST /api/invite/redeem does), so the owner's
    // "first friend" comes with the friendship, not at their next unrelated action.
    if (owner && (await makeFriends(env, user.id, owner))) {
      await checkBadges(env, owner);
      await checkBadges(env, user.id);
    }
  }

  // R8: answers that came with the code are saved for a user who has no score yet
  // (never over a finished quiz). quiz/complete is NOT run here: it needs the 18+ step.
  if (taken.pending_answers) await applyPendingAnswers(env, user.id, taken.pending_answers);

  const token = await createSession(c, user.id);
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

// GET /api/auth/invite?code=XXXX (fix round 1, R1-14; no session: the landing page asks it
// for a visitor who opened a friend's `/?invite=` link) → { valid, name }: the first name the
// code's owner gave with their username ("Sam (sam_5943)"), else either one; { valid: false, name: null } for a code that does
// not work (unknown, switched off, used up, expired, or an admin code with no owner). Never
// an email address or an id.
auth.get("/api/auth/invite", async (c) => {
  const { code } = query(c, z.object({ code: z.string().trim().min(1).max(64).transform((s) => s.toUpperCase()) }).strict());
  const r = await c.env.DB.prepare(
    `SELECT p.name, u.username FROM invite_codes i JOIN users u ON u.id = i.owner_user_id AND u.deleted_at IS NULL
       LEFT JOIN profiles p ON p.user_id = u.id
      WHERE i.code = ? AND i.disabled = 0 AND (i.max_uses IS NULL OR i.uses < i.max_uses)
        AND (i.expires_at IS NULL OR i.expires_at > ?)`,
  )
    .bind(code, nowIso())
    .first<{ name: string | null; username: string | null }>();
  // Release 4 (R2-12): the friends list shows usernames, so the invite names the username too
  // ("Sam (sam_5943)"), and the new friend recognises the same name in both places.
  const first = r?.name?.trim() || null;
  const name = first && r?.username ? `${first} (${r.username})` : first || r?.username || null;
  return c.json({ valid: !!r, name });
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

/** Saves the answers a sign-in code carried, unless the user already has a score. */
async function applyPendingAnswers(env: AppEnv["Bindings"], userId: string, raw: string): Promise<void> {
  const scored = await env.DB.prepare("SELECT confidence_score FROM profiles WHERE user_id = ?").bind(userId).first<{ confidence_score: number | null }>();
  if (scored?.confidence_score !== null && scored?.confidence_score !== undefined) return;
  const parsed = pendingAnswers.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
  const upsert = parsed.success ? upsertAnswersStmt(env, userId, parsed.data) : null;
  if (upsert) await upsert.run();
}

// Final fixes 2/5 (Ethan, 27 Sep 2026): { age_band: "13_17" | "18_plus" }, or the older
// { confirmed: true } (= 18 or older). "under_13" is refused and nothing is saved: the app
// then deletes the account it just made. The first answer stays (like the timestamp).
const confirmAgeBody = z.union([
  z.object({ confirmed: z.literal(true, { errorMap: () => ({ message: "Must be true." }) }) }).strict(),
  z.object({ age_band: z.enum(["under_13", ...AGE_BANDS]) }).strict(),
]);
auth.post("/api/auth/confirm-age", async (c) => {
  const input = await body(c, confirmAgeBody);
  const band = "age_band" in input ? input.age_band : "18_plus";
  if (band === "under_13") throw new ApiError("age_required", "Confidence is for ages 13 and up.", { under_13: true });
  const now = nowIso();
  const r = await c.env.DB.prepare(
    `UPDATE users SET age_band = CASE WHEN age_confirmed_at IS NULL THEN ?1 ELSE COALESCE(age_band, '18_plus') END,
            age_confirmed_at = COALESCE(age_confirmed_at, ?2), updated_at = ?2 WHERE id = ?3
     RETURNING age_confirmed_at, age_band`,
  )
    .bind(band, now, c.get("userId"))
    .first<{ age_confirmed_at: string; age_band: string | null }>();
  if (!r) throw new ApiError("not_found", "No such user.");
  return c.json({ age_confirmed: true, age_confirmed_at: r.age_confirmed_at, age_band: ageBandOf(r) });
});

