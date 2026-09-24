// Data for You `/app/you` (10.19).
// Reads: GET /api/auth/me, GET /api/profile, GET /api/xp, GET /api/streak,
// GET /api/badges, GET /api/friends, GET /api/invite.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import { loadProfile, mockProfileStore } from "./profile.ts";
import { mockFriendsStore } from "./friends.ts";
import type { Badges, FriendsList, FullProfile, Invite, Me, Streak, XpInfo } from "./types.ts";

export type YouData = { me: Me; profile: FullProfile; xp: XpInfo; streak: Streak; badges: Badges; friends: FriendsList; invite: Invite };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export async function loadYou(signal: AbortSignal): Promise<YouData> {
  if (isMock()) {
    const profile = clone(mockProfileStore());
    const me = clone(sample.me) as unknown as Me;
    me.user.username = profile.username;
    return {
      me,
      profile,
      xp: sample.xpFor(2340) as XpInfo,
      streak: clone(sample.streak),
      badges: clone(sample.badges),
      friends: clone(mockFriendsStore()),
      invite: clone(sample.invite),
    };
  }
  const o = { signal, mode: "load" as const };
  const [me, profile, xp, streak, badges, friends, invite] = await Promise.all([
    api.get<Me>("/api/auth/me", o),
    loadProfile(signal),
    api.get<XpInfo>("/api/xp", o),
    api.get<Streak>("/api/streak", o),
    api.get<Badges>("/api/badges", o),
    api.get<FriendsList>("/api/friends", o),
    api.get<Invite>("/api/invite", o),
  ]);
  return { me, profile, xp, streak, badges, friends, invite };
}

/** "Sam Lee" → "SL"; "sam_4821" → "S"; nothing → "—". */
export function initials(name: string | null | undefined, username: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length)
    return words
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("");
  const u = (username ?? "").replace(/[^a-z0-9]/gi, "");
  return u ? u[0]!.toUpperCase() : "—";
}
