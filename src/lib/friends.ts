// Friendships (§4.12): one row per side, A→B and B→A, so "my friends" is one
// indexed lookup and the badge count (friendships WHERE user_id = me) works.
import type { Env } from "../env";
import { nowIso, ulid } from "./ids";

export interface FriendRow {
  user_id: string;
  friend_id: string;
  status: "pending" | "accepted" | "blocked";
  requested_by: string;
  created_at: string;
}

/** Both sides of the pair: mine (me → them) and theirs (them → me). */
export async function pair(env: Env, me: string, them: string): Promise<{ mine: FriendRow | null; theirs: FriendRow | null }> {
  const r = await env.DB.prepare(
    `SELECT user_id, friend_id, status, requested_by, created_at FROM friendships
      WHERE (user_id = ?1 AND friend_id = ?2) OR (user_id = ?2 AND friend_id = ?1)`,
  )
    .bind(me, them)
    .all<FriendRow>();
  return {
    mine: r.results.find((x) => x.user_id === me) ?? null,
    theirs: r.results.find((x) => x.user_id === them) ?? null,
  };
}

/** Either side blocked the other. */
export const isBlocked = (p: { mine: FriendRow | null; theirs: FriendRow | null }) =>
  p.mine?.status === "blocked" || p.theirs?.status === "blocked";

/** Writes both rows with one status (upsert). */
export function setPairStmts(env: Env, a: string, b: string, status: "pending" | "accepted", requestedBy: string): D1PreparedStatement[] {
  const now = nowIso();
  const sql = `INSERT INTO friendships (id, user_id, friend_id, status, requested_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(user_id, friend_id) DO UPDATE SET status = excluded.status, requested_by = excluded.requested_by, updated_at = excluded.updated_at`;
  return [
    env.DB.prepare(sql).bind(ulid(), a, b, status, requestedBy, now, now),
    env.DB.prepare(sql).bind(ulid(), b, a, status, requestedBy, now, now),
  ];
}

export async function areFriends(env: Env, a: string, b: string): Promise<boolean> {
  const r = await env.DB.prepare("SELECT 1 AS x FROM friendships WHERE user_id = ? AND friend_id = ? AND status = 'accepted'")
    .bind(a, b)
    .first();
  return !!r;
}

/**
 * Makes two users friends at once (an invite code was used: the code's owner
 * asked for it by sharing it). Nothing happens if either side blocked the other.
 * Returns true when they are friends afterwards.
 */
export async function makeFriends(env: Env, a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const p = await pair(env, a, b);
  if (isBlocked(p)) return false;
  if (p.mine?.status === "accepted" && p.theirs?.status === "accepted") return true;
  await env.DB.batch(setPairStmts(env, a, b, "accepted", b));
  return true;
}
