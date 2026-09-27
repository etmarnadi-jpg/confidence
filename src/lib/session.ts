import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { AppEnv, Env, SessionUser } from "../env";
import { hmacHex, randomToken } from "./crypto";
import { nowIso, ulid } from "./ids";

export const SESSION_DAYS = 30;
const COOKIE = "sid";

/** Tokens never touch the database in the clear: only HMAC(SESSION_SECRET). */
export function tokenHash(env: Env, purpose: "sid" | "ml", token: string): Promise<string> {
  return hmacHex(env.SESSION_SECRET, `${purpose}:${token}`);
}

export async function createSession(c: Context<AppEnv>, userId: string): Promise<string> {
  const token = randomToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      ulid(),
      userId,
      await tokenHash(c.env, "sid", token),
      expires,
      c.req.header("cf-connecting-ip") ?? null,
      (c.req.header("user-agent") ?? "").slice(0, 200) || null,
      now.toISOString(),
      now.toISOString(),
    )
    .run();
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return token;
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE, { path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
}

/** Bearer token first (tests, future app), then the `sid` cookie. */
export function presentedToken(c: Context<AppEnv>): string | null {
  const auth = c.req.header("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return getCookie(c, COOKIE) ?? null;
}

export async function readSession(c: Context<AppEnv>): Promise<{ user: SessionUser; sessionId: string } | null> {
  const token = presentedToken(c);
  if (!token || token.length > 200) return null;
  const row = await c.env.DB.prepare(
    `SELECT s.id AS session_id, u.id, u.email, u.username, u.age_confirmed_at, u.age_band, u.is_admin, u.timezone,
            u.created_at, u.last_seen_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.deleted_at IS NULL`,
  )
    .bind(await tokenHash(c.env, "sid", token), nowIso())
    .first<SessionUser & { session_id: string }>();
  if (!row) return null;
  const { session_id, ...user } = row;

  // last_seen_at, written at most every 5 minutes to spare D1 writes.
  const last = user.last_seen_at ? Date.parse(user.last_seen_at) : 0;
  if (Date.now() - last > 5 * 60_000) {
    const write = c.env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(nowIso(), user.id).run();
    try {
      c.executionCtx.waitUntil(write);
    } catch {
      await write;
    }
  }
  return { user, sessionId: session_id };
}
