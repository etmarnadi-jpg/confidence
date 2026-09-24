// Data for Challenges `/app/you/challenges` (10.21, §8.10).
// Reads: GET /api/challenges, GET /api/friends (who can be challenged),
// GET /api/quests (this week's quests; a challenge uses one of the library quests).
// Writes: POST /api/challenges { opponent_id, quest_key }, POST .../:id/accept,
// POST .../:id/decline.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import { mockFriendsStore } from "./friends.ts";
import type { Challenge, Challenges, Friend, Me, Quest, Quests } from "./types.ts";

export type ChallengesData = { challenges: Challenges; friends: Friend[]; quests: Quest[]; myId: string };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The week's Sunday: week_start (a Monday) + 6 days, as "Sun 27 Sep" (§8.10). */
export function endsOn(weekStart: string): string {
  const [y, m, d] = weekStart.split("-").map(Number) as [number, number, number];
  const sun = new Date(Date.UTC(y, m - 1, d + 6));
  return `${DOW[sun.getUTCDay()]} ${sun.getUTCDate()} ${MON[sun.getUTCMonth()]}`;
}

/** Won / Lost for a finished challenge; null for a tie or one that never ran. */
// BH-02: the API sends `winner` from the reader's side: "me" | "opponent" | "tie" | null.
export function outcome(c: Challenge): "Won" | "Lost" | null {
  if (c.status !== "done" || !c.winner || c.winner === "tie") return null;
  return c.winner === "me" ? "Won" : "Lost";
}

/** Which side leads: "me", "them", or null when level. */
export function leader(c: Challenge): "me" | "them" | null {
  if (c.me.progress === c.opponent.progress) return null;
  return c.me.progress > c.opponent.progress ? "me" : "them";
}

// ------------------------------------------------------------------ sample store

let mock: Challenges | null = null;
let seq = 0;

function store(): Challenges {
  if (!mock) mock = clone(sample.challenges) as Challenges;
  return mock;
}

export async function loadChallenges(signal: AbortSignal): Promise<ChallengesData> {
  if (isMock()) {
    return {
      challenges: clone(store()),
      friends: clone(mockFriendsStore().friends),
      quests: (clone(sample.quests) as Quests).items.filter((q) => !q.custom),
      myId: sample.me.user.id,
    };
  }
  const o = { signal, mode: "load" as const };
  const [challenges, friends, quests, me] = await Promise.all([
    api.get<Challenges>("/api/challenges", o),
    api.get<{ friends: Friend[] }>("/api/friends", o),
    api.get<Quests>("/api/quests", o),
    api.get<Me>("/api/auth/me", o),
  ]);
  return { challenges, friends: friends.friends, quests: quests.items.filter((q) => !q.custom), myId: me.user.id };
}

export async function sendChallenge(opponentId: string, questKey: string): Promise<Challenge> {
  if (!isMock()) return (await api.post<{ challenge: Challenge }>("/api/challenges", { opponent_id: opponentId, quest_key: questKey }, { mode: "action" })).challenge;
  const f = mockFriendsStore().friends.find((x) => x.id === opponentId);
  const q = (sample.quests as Quests).items.find((x) => x.key === questKey);
  const c: Challenge = {
    id: `c-new${++seq}`,
    quest_key: questKey,
    title: q?.title ?? questKey,
    metric: q?.metric ?? "tasks",
    target: q?.target ?? 1,
    week_start: sample.planToday.week_start,
    status: "pending",
    direction: "sent",
    me: { progress: 0 },
    opponent: { id: opponentId, username: f?.username ?? null, progress: 0 },
    winner: null,
    xp_awarded: 0,
    settled_at: null,
    created_at: new Date().toISOString(),
  };
  store().pending.unshift(c);
  return clone(c);
}

export async function answerChallenge(id: string, yes: boolean): Promise<Challenge> {
  if (!isMock()) return (await api.post<{ challenge: Challenge }>(`/api/challenges/${encodeURIComponent(id)}/${yes ? "accept" : "decline"}`, undefined, { mode: "action" })).challenge;
  const s = store();
  const c = s.pending.find((x) => x.id === id)!;
  s.pending = s.pending.filter((x) => x.id !== id);
  c.status = yes ? "active" : "declined";
  if (yes) s.active.unshift(c);
  else s.history.unshift(c);
  return clone(c);
}
