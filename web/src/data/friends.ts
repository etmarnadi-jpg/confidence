// Data for Friends `/app/you/friends` (10.20, §8.9).
// Reads: GET /api/friends, GET /api/leaderboard/friends, GET /api/leaderboard/global,
// GET /api/auth/me (my username: the TOP 100 has no ids or `me` flag).
// Writes: POST /api/friends/request { username }, POST /api/invite/redeem { code },
// POST /api/friends/:id/accept, POST /api/friends/:id/decline, DELETE /api/friends/:id.
import { ApiFailure, api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { FriendsBoard, FriendsList, GlobalBoard, Me } from "./types.ts";

export type FriendsData = { list: FriendsList; board: FriendsBoard; top: GlobalBoard; myName: string | null };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ------------------------------------------------------------------ sample store

let mockList: FriendsList | null = null;
let mockBoard: FriendsBoard | null = null;

export function mockFriendsStore(): FriendsList {
  if (!mockList) mockList = clone(sample.friends);
  return mockList;
}

function mockBoardStore(): FriendsBoard {
  if (!mockBoard) mockBoard = clone(sample.friendsBoard);
  return mockBoard;
}

/** Re-ranks the sample board after a friend comes or goes. */
function rerank(b: FriendsBoard) {
  b.items.sort((x, y) => y.xp_week - x.xp_week);
  b.items.forEach((x, i) => (x.position = i + 1));
}

// ------------------------------------------------------------------ load

export async function loadFriends(signal: AbortSignal): Promise<FriendsData> {
  if (isMock()) {
    return { list: clone(mockFriendsStore()), board: clone(mockBoardStore()), top: clone(sample.globalBoard), myName: sample.me.user.username };
  }
  const o = { signal, mode: "load" as const };
  const [list, board, top, me] = await Promise.all([
    api.get<FriendsList>("/api/friends", o),
    api.get<FriendsBoard>("/api/leaderboard/friends", o),
    api.get<GlobalBoard>("/api/leaderboard/global", o),
    api.get<Me>("/api/auth/me", o),
  ]);
  return { list, board, top, myName: me.user.username ?? me.profile.username ?? null };
}

// ------------------------------------------------------------------ the Add field (§8.9)

export const CODE_RE = /^[A-Z0-9-]{6,12}$/;
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/** How the Add field reads its text: a username, an invite code, or both. */
export function readAdd(text: string): { username: string | null; code: string | null } {
  const t = text.trim().replace(/^@/, "");
  const lower = t.toLowerCase();
  const upper = t.toUpperCase();
  return { username: USERNAME_RE.test(lower) ? lower : null, code: CODE_RE.test(upper) ? upper : null };
}

/** "signup": the code was a sign-up invite (no owner), so no one was added (BH-14). */
export type AddResult = { kind: "requested" | "friends" | "signup"; username: string | null };

type Poster = <T>(path: string, body: unknown) => Promise<T>;

/**
 * §8.9: a text that is a valid username is sent as a friend request first; if no
 * one has that username (404) and the text is also code-shaped, it is redeemed as
 * an invite code (instant friends). A code-shaped text that is not a username is
 * redeemed straight away. Anything else goes as a request (the server answers).
 */
export async function addFriendWith(text: string, post: Poster): Promise<AddResult> {
  const { username, code } = readAdd(text);
  const redeem = async (): Promise<AddResult> => {
    const r = await post<{ friend: { username: string | null } | null }>("/api/invite/redeem", { code });
    return r.friend ? { kind: "friends", username: r.friend.username ?? null } : { kind: "signup", username: null };
  };
  if (username) {
    try {
      const r = await post<{ status: string; friend: { username: string | null } }>("/api/friends/request", { username });
      return { kind: r.status === "accepted" ? "friends" : "requested", username: r.friend?.username ?? username };
    } catch (e) {
      if (code && e instanceof ApiFailure && e.status === 404) return redeem();
      throw e;
    }
  }
  if (code) return redeem();
  const r = await post<{ status: string; friend: { username: string | null } }>("/api/friends/request", { username: text.trim().replace(/^@/, "").toLowerCase() });
  return { kind: r.status === "accepted" ? "friends" : "requested", username: r.friend?.username ?? null };
}

/** The note line after Add. */
export function addNote(r: AddResult): string {
  if (r.kind === "signup") return "That code is for signing up, not for adding a friend.";
  return r.kind === "friends" ? `You and ${r.username ?? "—"} are friends.` : "Request sent.";
}

export async function addFriend(text: string): Promise<AddResult> {
  if (!isMock()) return addFriendWith(text, (path, body) => api.post(path, body, { mode: "action" }));
  // Sample mode runs the same rule against the sample users and invite codes.
  return addFriendWith(text, async <T>(path: string, body: unknown): Promise<T> => {
    const b = body as { username?: string; code?: string };
    if (path === "/api/invite/redeem") {
      const inv = sample.adminInvites.items.find((i) => i.code === b.code && i.owner_username);
      if (!inv) throw new ApiFailure({ kind: "note", text: "That code does not work." }, 404, null);
      return { redeemed: true, already_friends: false, friend: { id: inv.owner_user_id, username: inv.owner_username } } as T;
    }
    const names = new Set([...sample.adminUsers.items.map((u) => u.username), ...sample.globalBoard.items.map((u) => u.username)]);
    if (!b.username || !names.has(b.username)) throw new ApiFailure({ kind: "note", text: "No one by that name or code." }, 404, null);
    const known = { id: `u-${b.username.split("_")[0]}`, username: b.username };
    const l = mockFriendsStore();
    if (l.friends.some((f) => f.id === known.id)) throw new ApiFailure({ kind: "note", text: "You are already friends." }, 409, null);
    if (l.pending_out.some((f) => f.id === known.id)) throw new ApiFailure({ kind: "note", text: "You already asked. Waiting for them." }, 409, null);
    l.pending_out.unshift({ id: known.id, username: known.username, requested_at: new Date().toISOString() });
    return { status: "pending", friend: { id: known.id, username: known.username } } as T;
  });
}

// ------------------------------------------------------------------ requests and friends

export async function acceptFriend(id: string): Promise<void> {
  if (!isMock()) {
    await api.post(`/api/friends/${encodeURIComponent(id)}/accept`, undefined, { mode: "action" });
    return;
  }
  const l = mockFriendsStore();
  const r = l.pending_in.find((x) => x.id === id);
  l.pending_in = l.pending_in.filter((x) => x.id !== id);
  if (r) {
    l.friends.push({ id, username: r.username, rank_name: "Rookie", xp_week: 0, since: new Date().toISOString() });
    const b = mockBoardStore();
    b.items.push({ position: 0, id, username: r.username, me: false, xp_week: 0, rank_name: "Rookie" });
    rerank(b);
  }
}

export async function declineFriend(id: string): Promise<void> {
  if (!isMock()) {
    await api.post(`/api/friends/${encodeURIComponent(id)}/decline`, undefined, { mode: "action" });
    return;
  }
  const l = mockFriendsStore();
  l.pending_in = l.pending_in.filter((x) => x.id !== id);
}

/** Unfriend, or take back my request. */
export async function removeFriend(id: string): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/friends/${encodeURIComponent(id)}`, { mode: "action" });
    return;
  }
  const l = mockFriendsStore();
  l.friends = l.friends.filter((x) => x.id !== id);
  l.pending_out = l.pending_out.filter((x) => x.id !== id);
  const b = mockBoardStore();
  b.items = b.items.filter((x) => x.id !== id);
  rerank(b);
}
