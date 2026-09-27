import type { Env, SessionUser } from "../env";
import { adminEmails } from "./settings";
import { nowIso, ulid } from "./ids";

export const GOALS = ["social", "fitness", "mindset", "looks"] as const;
export const DEFAULT_TIMEZONE = "America/Los_Angeles";

export const AGE_BANDS = ["13_17", "18_plus"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** The account's age band: null until confirmed; a confirmed account without a band is 18 or older. */
export function ageBandOf(u: Pick<SessionUser, "age_confirmed_at" | "age_band">): AgeBand | null {
  if (!u.age_confirmed_at) return null;
  return u.age_band === "13_17" ? "13_17" : "18_plus";
}

export function publicUser(u: SessionUser) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    age_confirmed: !!u.age_confirmed_at,
    age_band: ageBandOf(u),
    is_admin: u.is_admin === 1 || adminEmails().includes(u.email.toLowerCase()),
    created_at: u.created_at,
  };
}

export async function userById(env: Env, id: string): Promise<SessionUser | null> {
  return env.DB.prepare(
    `SELECT id, email, username, age_confirmed_at, age_band, is_admin, timezone, created_at, last_seen_at
       FROM users WHERE id = ? AND deleted_at IS NULL`,
  )
    .bind(id)
    .first<SessionUser>();
}

/** Creates the user and an empty profile. Safe against a double click (email is UNIQUE). */
export async function createUser(env: Env, email: string, inviteCode: string | null): Promise<string> {
  const id = ulid();
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, email, invite_code_used, timezone, is_admin, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
    ).bind(id, email, inviteCode, DEFAULT_TIMEZONE, now, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO profiles (id, user_id, goals, units, notify_morning, notify_evening, muted, created_at, updated_at)
       SELECT ?, id, '[]', 'imperial', '07:30', '20:00', 0, ?, ? FROM users WHERE email = ?`,
    ).bind(ulid(), now, now, email),
  ]);
  const row = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  return row!.id;
}

interface ProfileRow {
  name: string | null;
  avatar_key: string | null;
  goals: string | null;
  units: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  notify_morning: string | null;
  notify_evening: string | null;
  muted: number | null;
  confidence_score: number | null;
  current_program_id: string | null;
  program_started_on: string | null;
  minutes_per_day: number | null;
  updated_at: string | null;
  username: string | null;
  timezone: string | null;
  notify_streak_risk: number | null;
  notify_plan_ready: number | null;
}

export async function loadProfile(env: Env, userId: string) {
  const r = await env.DB.prepare(
    `SELECT p.name, p.avatar_key, p.goals, p.units, p.height_cm, p.weight_kg, p.notify_morning,
            p.notify_evening, p.muted, p.confidence_score, p.current_program_id, p.program_started_on,
            p.minutes_per_day, p.updated_at, u.username, u.timezone, p.notify_streak_risk, p.notify_plan_ready
       FROM users u LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id = ?`,
  )
    .bind(userId)
    .first<ProfileRow>();
  if (!r) return null;
  let goals: string[] = [];
  try {
    const parsed = JSON.parse(r.goals ?? "[]");
    if (Array.isArray(parsed)) goals = parsed.filter((g): g is string => typeof g === "string");
  } catch {
    goals = [];
  }
  return {
    name: r.name,
    username: r.username,
    avatar_key: r.avatar_key,
    avatar_url: r.avatar_key ? `/api/profile/avatar?v=${r.avatar_key}` : null,
    goals,
    units: r.units ?? "imperial",
    height_cm: r.height_cm,
    weight_kg: r.weight_kg,
    timezone: r.timezone ?? DEFAULT_TIMEZONE,
    notify_morning: r.notify_morning ?? "07:30",
    notify_evening: r.notify_evening ?? "20:00",
    muted: r.muted === 1,
    // R9: the Settings reminder switches (on unless turned off).
    notify_streak_risk: r.notify_streak_risk !== 0,
    notify_plan_ready: r.notify_plan_ready !== 0,
    confidence_score: r.confidence_score,
    current_program_id: r.current_program_id,
    program_started_on: r.program_started_on,
    minutes_per_day: r.minutes_per_day,
    updated_at: r.updated_at,
  };
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
