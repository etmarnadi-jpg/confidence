// §4.12 Friends, invites, leaderboard, challenges.
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv, Env } from "../env";
import { gate } from "../lib/gate";
import { ApiError, fail } from "../lib/errors";
import { nowIso, ulid } from "../lib/ids";
import { body } from "../lib/validate";
import { addDays, isDate, isoWeekday, localMidnightUtc, mondayOf } from "../lib/dates";
import { todayFor, userCtx } from "../lib/plans";
import { rankFor } from "../lib/xp";
import { QUESTS } from "../lib/seed";
import { checkBadges } from "../lib/progress";
import { isBlocked, makeFriends, pair, setPairStmts, areFriends } from "../lib/friends";
import { inBackground, notifyUser } from "../lib/notify";

export const friends = new Hono<AppEnv>();
gate(friends, "/api/invite", "/api/friends", "/api/leaderboard", "/api/challenges");

/** Invite codes users make for their friends: this many sign-ups each. */
export const USER_INVITE_USES = 10;

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export function newInviteCode(len = 8): string {
  const b = crypto.getRandomValues(new Uint8Array(len));
  let s = "";
  for (const x of b) s += CODE_ALPHABET[x % CODE_ALPHABET.length];
  return s;
}

const VALID_CODE_SQL = `code = ? AND disabled = 0 AND (max_uses IS NULL OR uses < max_uses) AND (expires_at IS NULL OR expires_at > ?)`;
const codeSchema = z.string().trim().min(3).max(64).transform((s) => s.toUpperCase());
const idParam = (s: string | undefined) => {
  if (!s || s.length > 40 || !/^[0-9A-Za-z]+$/.test(s)) throw new ApiError("not_found", "No such person.");
  return s;
};

async function username(env: Env, id: string): Promise<string | null> {
  const r = await env.DB.prepare("SELECT username FROM users WHERE id = ?").bind(id).first<{ username: string | null }>();
  return r?.username ?? null;
}
const displayName = (u: string | null) => u ?? "Someone";

/** XP this week (in the viewer's week) and all time, for a list of users. */
async function xpFor(env: Env, ids: string[], from: string, to: string): Promise<Map<string, { week: number; total: number }>> {
  const m = new Map<string, { week: number; total: number }>();
  if (!ids.length) return m;
  const r = await env.DB.prepare(
    `SELECT j.value AS id,
            (SELECT COALESCE(SUM(amount), 0) FROM xp_events e WHERE e.user_id = j.value AND e.created_at >= ?2 AND e.created_at < ?3) AS week,
            (SELECT COALESCE(SUM(amount), 0) FROM xp_events e WHERE e.user_id = j.value) AS total
       FROM json_each(?1) j`,
  )
    .bind(JSON.stringify(ids), from, to)
    .all<{ id: string; week: number; total: number }>();
  for (const x of r.results) m.set(x.id, { week: x.week, total: x.total });
  return m;
}

function weekBounds(tz: string, weekStart: string) {
  return { from: localMidnightUtc(tz, weekStart), to: localMidnightUtc(tz, addDays(weekStart, 7)) };
}

// ------------------------------------------------------------------ invites

async function myCode(env: Env, userId: string) {
  let row = await env.DB.prepare(
    // BH-10: a used-up code is not handed out again; a fresh one is made below.
    "SELECT code, uses, max_uses FROM invite_codes WHERE owner_user_id = ? AND disabled = 0 AND (max_uses IS NULL OR uses < max_uses) ORDER BY created_at LIMIT 1",
  )
    .bind(userId)
    .first<{ code: string; uses: number; max_uses: number | null }>();
  if (!row) {
    const now = nowIso();
    for (let i = 0; i < 3 && !row; i++) {
      const code = newInviteCode();
      const ins = await env.DB.prepare(
        `INSERT INTO invite_codes (id, code, owner_user_id, uses, max_uses, expires_at, disabled, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, NULL, 0, ?, ?) ON CONFLICT(code) DO NOTHING RETURNING code, uses, max_uses`,
      )
        .bind(ulid(), code, userId, USER_INVITE_USES, now, now)
        .first<{ code: string; uses: number; max_uses: number | null }>();
      row = ins ?? null;
    }
  }
  if (!row) throw new ApiError("server_error", "Could not make an invite code.");
  return row;
}

// GET /api/invite → my code + link
friends.get("/api/invite", async (c) => {
  const r = await myCode(c.env, c.get("userId"));
  return c.json({ code: r.code, link: `${c.env.APP_ORIGIN}/?invite=${r.code}`, uses: r.uses, max_uses: r.max_uses });
});

// POST /api/invite/redeem { code } → a friend's code makes you friends at once; an admin code just checks out
friends.post("/api/invite/redeem", async (c) => {
  const input = await body(c, z.object({ code: codeSchema }).strict());
  const env = c.env;
  const me = c.get("userId");
  const code = await env.DB.prepare(`SELECT code, owner_user_id FROM invite_codes WHERE ${VALID_CODE_SQL}`)
    .bind(input.code, nowIso())
    .first<{ code: string; owner_user_id: string | null }>();
  if (!code) return fail(c, "not_found", "That invite code is not valid.");
  if (!code.owner_user_id) return c.json({ redeemed: true, friend: null });
  if (code.owner_user_id === me) return fail(c, "bad_request", "That is your own code.");
  const owner = await env.DB.prepare("SELECT id, username FROM users WHERE id = ? AND deleted_at IS NULL")
    .bind(code.owner_user_id)
    .first<{ id: string; username: string | null }>();
  if (!owner) return fail(c, "not_found", "That invite code is not valid.");
  const already = await areFriends(env, me, owner.id);
  if (!already && !(await makeFriends(env, me, owner.id))) return fail(c, "forbidden", "You cannot add this person.");
  if (!already) {
    await checkBadges(env, me);
    await checkBadges(env, owner.id);
  }
  return c.json({ redeemed: true, already_friends: already, friend: { id: owner.id, username: owner.username } });
});

// ------------------------------------------------------------------ friends

friends.get("/api/friends", async (c) => {
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const r = await env.DB.prepare(
    `SELECT f.friend_id AS id, us.username, f.status, f.requested_by, f.created_at, f.updated_at
       FROM friendships f JOIN users us ON us.id = f.friend_id AND us.deleted_at IS NULL
      WHERE f.user_id = ? ORDER BY f.updated_at DESC`,
  )
    .bind(u.id)
    .all<{ id: string; username: string | null; status: string; requested_by: string; created_at: string; updated_at: string }>();
  const accepted = r.results.filter((x) => x.status === "accepted");
  const { from, to } = weekBounds(u.timezone, mondayOf(todayFor(u)));
  const xp = await xpFor(env, accepted.map((x) => x.id), from, to);
  return c.json({
    friends: accepted
      .map((x) => ({ id: x.id, username: x.username, rank_name: rankFor(xp.get(x.id)?.total ?? 0).rank_name, xp_week: xp.get(x.id)?.week ?? 0, since: x.updated_at }))
      .sort((a, b) => b.xp_week - a.xp_week),
    pending_in: r.results.filter((x) => x.status === "pending" && x.requested_by !== u.id).map((x) => ({ id: x.id, username: x.username, requested_at: x.created_at })),
    pending_out: r.results.filter((x) => x.status === "pending" && x.requested_by === u.id).map((x) => ({ id: x.id, username: x.username, requested_at: x.created_at })),
    blocked: r.results.filter((x) => x.status === "blocked").map((x) => ({ id: x.id, username: x.username })),
  });
});

// POST /api/friends/request { username } | { code }
friends.post("/api/friends/request", async (c) => {
  const input = await body(
    c,
    z
      .object({ username: z.string().trim().toLowerCase().min(1).max(40).optional(), code: codeSchema.optional() })
      .strict()
      .refine((x) => (x.username ? 1 : 0) + (x.code ? 1 : 0) === 1, "Send a username or a code."),
  );
  const env = c.env;
  const me = c.get("userId");
  const target = input.username
    ? await env.DB.prepare("SELECT id, username FROM users WHERE username = ? AND deleted_at IS NULL AND age_confirmed_at IS NOT NULL")
        .bind(input.username)
        .first<{ id: string; username: string | null }>()
    : await env.DB.prepare(
        `SELECT u.id, u.username FROM invite_codes i JOIN users u ON u.id = i.owner_user_id
          WHERE i.code = ? AND i.disabled = 0 AND u.deleted_at IS NULL AND u.age_confirmed_at IS NOT NULL`,
      )
        .bind(input.code)
        .first<{ id: string; username: string | null }>();
  if (!target) return fail(c, "not_found", "No one by that name or code.");
  if (target.id === me) return fail(c, "bad_request", "That is you.");
  const p = await pair(env, me, target.id);
  // Blocked users cannot ask again (either direction). The message does not say who blocked whom.
  if (isBlocked(p)) return fail(c, "forbidden", "You cannot send this person a request.");
  if (p.mine?.status === "accepted") return fail(c, "conflict", "You are already friends.");
  if (p.mine?.status === "pending" && p.mine.requested_by === me) return fail(c, "conflict", "You already asked. Waiting for them.");

  const myName = displayName(await username(env, me));
  if (p.mine?.status === "pending" && p.mine.requested_by === target.id) {
    // They asked first: asking back accepts.
    await env.DB.batch(setPairStmts(env, me, target.id, "accepted", target.id));
    await checkBadges(env, me);
    await checkBadges(env, target.id);
    await inBackground(c, notifyUser(env, target.id, { kind: "friend", title: "New friend", body: `${myName} is now your friend.`, path: "/app/you/friends" }));
    return c.json({ status: "accepted", friend: { id: target.id, username: target.username } });
  }
  await env.DB.batch(setPairStmts(env, me, target.id, "pending", me));
  await inBackground(c, notifyUser(env, target.id, { kind: "friend", title: "Friend request", body: `${myName} wants to be your friend.`, path: "/app/you/friends" }));
  return c.json({ status: "pending", friend: { id: target.id, username: target.username } }, 201);
});

// POST /api/friends/:id/accept — only the person who was asked
friends.post("/api/friends/:id/accept", async (c) => {
  const env = c.env;
  const me = c.get("userId");
  const them = idParam(c.req.param("id"));
  const p = await pair(env, me, them);
  if (!p.mine || p.mine.status !== "pending" || p.mine.requested_by === me) return fail(c, "not_found", "No request from this person.");
  await env.DB.batch(setPairStmts(env, me, them, "accepted", them));
  const badges = await checkBadges(env, me);
  await checkBadges(env, them);
  const myName = displayName(await username(env, me));
  await inBackground(c, notifyUser(env, them, { kind: "friend", title: "Request accepted", body: `${myName} accepted your friend request.`, path: "/app/you/friends" }));
  return c.json({ status: "accepted", friend: { id: them, username: await username(env, them) }, badges_earned: badges });
});

// POST /api/friends/:id/decline — the person asked says no; both rows go
friends.post("/api/friends/:id/decline", async (c) => {
  const env = c.env;
  const me = c.get("userId");
  const them = idParam(c.req.param("id"));
  const p = await pair(env, me, them);
  if (!p.mine || p.mine.status !== "pending" || p.mine.requested_by === me) return fail(c, "not_found", "No request from this person.");
  await env.DB.prepare("DELETE FROM friendships WHERE (user_id = ?1 AND friend_id = ?2) OR (user_id = ?2 AND friend_id = ?1)").bind(me, them).run();
  return c.json({ status: "declined" });
});

// DELETE /api/friends/:id — unfriend, cancel my request, or lift my block
friends.delete("/api/friends/:id", async (c) => {
  const env = c.env;
  const me = c.get("userId");
  const them = idParam(c.req.param("id"));
  const p = await pair(env, me, them);
  if (!p.mine) return fail(c, "not_found", "Not in your friends list.");
  if (p.mine.status === "blocked") {
    await env.DB.prepare("DELETE FROM friendships WHERE user_id = ? AND friend_id = ?").bind(me, them).run();
    return c.json({ removed: true, was: "blocked" });
  }
  // Their row stays only if it is their block of me. BH-32: open challenges between the
  // two end with the friendship (as a block does).
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM friendships WHERE user_id = ? AND friend_id = ?").bind(me, them),
    env.DB.prepare("DELETE FROM friendships WHERE user_id = ? AND friend_id = ? AND status != 'blocked'").bind(them, me),
    env.DB.prepare(
      `UPDATE challenges SET status = 'declined', updated_at = ?3
        WHERE status IN ('pending', 'active') AND ((creator_id = ?1 AND opponent_id = ?2) OR (creator_id = ?2 AND opponent_id = ?1))`,
    ).bind(me, them, now),
  ]);
  return c.json({ removed: true, was: p.mine.status });
});

// POST /api/friends/:id/block — my row becomes 'blocked', theirs goes; open challenges between us end
friends.post("/api/friends/:id/block", async (c) => {
  const env = c.env;
  const me = c.get("userId");
  const them = idParam(c.req.param("id"));
  const exists = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND deleted_at IS NULL").bind(them).first();
  if (!exists || them === me) return fail(c, "not_found", "No such person.");
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO friendships (id, user_id, friend_id, status, requested_by, created_at, updated_at) VALUES (?, ?, ?, 'blocked', ?, ?, ?)
       ON CONFLICT(user_id, friend_id) DO UPDATE SET status = 'blocked', requested_by = excluded.requested_by, updated_at = excluded.updated_at`,
    ).bind(ulid(), me, them, me, now, now),
    env.DB.prepare("DELETE FROM friendships WHERE user_id = ? AND friend_id = ? AND status != 'blocked'").bind(them, me),
    env.DB.prepare(
      `UPDATE challenges SET status = 'declined', updated_at = ?3
        WHERE status IN ('pending', 'active') AND ((creator_id = ?1 AND opponent_id = ?2) OR (creator_id = ?2 AND opponent_id = ?1))`,
    ).bind(me, them, now),
  ]);
  return c.json({ status: "blocked" });
});

// ------------------------------------------------------------------ leaderboards

const weekQuery = z
  .string()
  .refine((s) => isDate(s) && isoWeekday(s) === 1, "A Monday, like 2026-09-21.")
  .optional();
const leaderboardQuery = z.object({ week_start: z.preprocess((s) => s || undefined, weekQuery) });

// GET /api/leaderboard/friends?week_start= → me + friends by that week's XP
friends.get("/api/leaderboard/friends", async (c) => {
  const env = c.env;
  const q = leaderboardQuery.safeParse(c.req.query());
  if (!q.success) return fail(c, "validation_failed", q.error.issues[0]?.message ?? "Bad week_start.", { fields: ["week_start"] });
  const u = await userCtx(env, c.get("userId"));
  const weekStart = q.data.week_start ?? mondayOf(todayFor(u));
  const r = await env.DB.prepare(
    `SELECT us.id, us.username FROM users us WHERE us.id = ?1
     UNION ALL
     SELECT us.id, us.username FROM friendships f JOIN users us ON us.id = f.friend_id AND us.deleted_at IS NULL
      WHERE f.user_id = ?1 AND f.status = 'accepted'`,
  )
    .bind(u.id)
    .all<{ id: string; username: string | null }>();
  const { from, to } = weekBounds(u.timezone, weekStart);
  const xp = await xpFor(env, r.results.map((x) => x.id), from, to);
  const items = r.results
    .map((x) => ({ id: x.id, username: x.username, me: x.id === u.id, xp_week: xp.get(x.id)?.week ?? 0, rank_name: rankFor(xp.get(x.id)?.total ?? 0).rank_name }))
    .sort((a, b) => b.xp_week - a.xp_week || Number(b.me) - Number(a.me))
    .map((x, i) => ({ position: i + 1, ...x }));
  return c.json({ week_start: weekStart, items });
});

// GET /api/leaderboard/global → top 100 by all-time XP. Only { username, rank_name, xp }: no ids, no emails.
friends.get("/api/leaderboard/global", async (c) => {
  const r = await c.env.DB.prepare(
    `SELECT us.username, SUM(e.amount) AS xp FROM xp_events e JOIN users us ON us.id = e.user_id
      WHERE us.deleted_at IS NULL AND us.username IS NOT NULL
      GROUP BY e.user_id HAVING xp > 0 ORDER BY xp DESC, us.username LIMIT 100`,
  ).all<{ username: string; xp: number }>();
  return c.json({ items: r.results.map((x) => ({ username: x.username, rank_name: rankFor(x.xp).rank_name, xp: x.xp })) });
});

// ------------------------------------------------------------------ challenges

interface ChallengeRow {
  id: string;
  creator_id: string;
  opponent_id: string;
  quest_key: string;
  metric: string;
  target: number;
  week_start: string;
  status: string;
  creator_progress: number;
  opponent_progress: number;
  winner_id: string | null;
  xp_awarded: number;
  settled_at: string | null;
  created_at: string;
  creator_username: string | null;
  opponent_username: string | null;
}

const CH_SELECT = `SELECT ch.*, cu.username AS creator_username, ou.username AS opponent_username
                     FROM challenges ch JOIN users cu ON cu.id = ch.creator_id JOIN users ou ON ou.id = ch.opponent_id`;

function challengeOut(ch: ChallengeRow, me: string) {
  const mine = ch.creator_id === me;
  const q = QUESTS.find((x) => x.key === ch.quest_key);
  return {
    id: ch.id,
    quest_key: ch.quest_key,
    title: q?.title ?? ch.quest_key,
    metric: ch.metric,
    target: ch.target,
    week_start: ch.week_start,
    status: ch.status,
    direction: mine ? "sent" : "received",
    me: { progress: mine ? ch.creator_progress : ch.opponent_progress },
    opponent: {
      id: mine ? ch.opponent_id : ch.creator_id,
      username: mine ? ch.opponent_username : ch.creator_username,
      progress: mine ? ch.opponent_progress : ch.creator_progress,
    },
    winner: ch.status !== "done" ? null : ch.winner_id === null ? "tie" : ch.winner_id === me ? "me" : "opponent",
    xp_awarded: ch.winner_id === me ? ch.xp_awarded : 0,
    settled_at: ch.settled_at,
    created_at: ch.created_at,
  };
}

async function loadChallenge(env: Env, id: string, me: string): Promise<ChallengeRow> {
  if (id.length > 40) throw new ApiError("not_found", "No such challenge.");
  const ch = await env.DB.prepare(`${CH_SELECT} WHERE ch.id = ?1 AND (ch.creator_id = ?2 OR ch.opponent_id = ?2)`).bind(id, me).first<ChallengeRow>();
  if (!ch) throw new ApiError("not_found", "No such challenge.");
  return ch;
}

// POST /api/challenges { opponent_id, quest_key } → pending, for this week
friends.post("/api/challenges", async (c) => {
  const input = await body(c, z.object({ opponent_id: z.string().min(1).max(40), quest_key: z.string().min(1).max(60) }).strict());
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const quest = QUESTS.find((q) => q.key === input.quest_key);
  if (!quest) return fail(c, "not_found", "No such quest.");
  if (input.opponent_id === u.id) return fail(c, "bad_request", "You cannot challenge yourself.");
  if (!(await areFriends(env, u.id, input.opponent_id)) || !(await areFriends(env, input.opponent_id, u.id))) {
    return fail(c, "forbidden", "You can only challenge a friend.");
  }
  const weekStart = mondayOf(todayFor(u));
  const dup = await env.DB.prepare(
    `SELECT id FROM challenges WHERE status IN ('pending', 'active') AND week_start = ?3 AND quest_key = ?4
        AND ((creator_id = ?1 AND opponent_id = ?2) OR (creator_id = ?2 AND opponent_id = ?1))`,
  )
    .bind(u.id, input.opponent_id, weekStart, quest.key)
    .first<{ id: string }>();
  if (dup) return fail(c, "conflict", "You two already have this challenge this week.", { challenge_id: dup.id });
  const now = nowIso();
  const id = ulid();
  await env.DB.prepare(
    `INSERT INTO challenges (id, creator_id, opponent_id, quest_key, metric, target, week_start, status, creator_progress, opponent_progress,
                             winner_id, xp_awarded, settled_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, 0, NULL, 0, NULL, ?, ?)`,
  )
    .bind(id, u.id, input.opponent_id, quest.key, quest.metric, quest.target, weekStart, now, now)
    .run();
  const ch = await loadChallenge(env, id, u.id);
  await inBackground(
    c,
    notifyUser(env, input.opponent_id, { kind: "challenge", title: "New challenge", body: `${displayName(ch.creator_username)} challenged you: ${quest.title}.`, path: "/app/you/challenges" }),
  );
  return c.json({ challenge: challengeOut(ch, u.id) }, 201);
});

async function answer(c: Context<AppEnv>, accept: boolean) {
  const env = c.env;
  const u = await userCtx(env, c.get("userId"));
  const ch = await loadChallenge(env, c.req.param("id") ?? "", u.id);
  if (ch.opponent_id !== u.id) return fail(c, "forbidden", "Only the person challenged can answer.");
  if (ch.status !== "pending") return fail(c, "conflict", `This challenge is ${ch.status}.`);
  if (accept && ch.week_start < mondayOf(todayFor(u))) return fail(c, "conflict", "That week is over.");
  // BH-32: only friends can start a challenge.
  if (accept && (!(await areFriends(env, u.id, ch.creator_id)) || !(await areFriends(env, ch.creator_id, u.id)))) {
    return fail(c, "forbidden", "You can only accept a challenge from a friend.");
  }
  const r = await env.DB.prepare("UPDATE challenges SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending' RETURNING id")
    .bind(accept ? "active" : "declined", nowIso(), ch.id)
    .first();
  if (!r) return fail(c, "conflict", "This challenge was already answered.");
  return c.json({ challenge: challengeOut(await loadChallenge(env, ch.id, u.id), u.id) });
}
friends.post("/api/challenges/:id/accept", (c) => answer(c, true));
friends.post("/api/challenges/:id/decline", (c) => answer(c, false));

// GET /api/challenges → { active, pending, history }. Each challenge's `winner` is from the reader's side: "me" | "opponent" | "tie" for a finished one (status "done"), null otherwise.
friends.get("/api/challenges", async (c) => {
  const me = c.get("userId");
  const r = await c.env.DB.prepare(`${CH_SELECT} WHERE ch.creator_id = ?1 OR ch.opponent_id = ?1 ORDER BY ch.created_at DESC LIMIT 200`)
    .bind(me)
    .all<ChallengeRow>();
  const all = r.results.map((x) => challengeOut(x, me));
  return c.json({
    active: all.filter((x) => x.status === "active"),
    pending: all.filter((x) => x.status === "pending"),
    history: all.filter((x) => x.status === "done" || x.status === "declined"),
  });
});
