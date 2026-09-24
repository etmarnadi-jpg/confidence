// Data for Settings `/app/you/settings` (10.22).
// Reads: GET /api/profile (with the reminder switches, R9), GET /api/auth/me,
// GET /api/push/vapid-public-key (read before any tap, so the subscribe runs inside
// the tap handler), and this browser's push state.
// Writes: PATCH /api/profile, PUT / DELETE /api/profile/avatar, POST /api/auth/password,
// POST /api/auth/logout-all, GET /api/export (a JSON download), DELETE /api/account,
// POST / DELETE /api/push/subscribe, POST /api/push/test.
import { api } from "../api.ts";
import { pushState, type PushState } from "../lib/push.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import { forgetProfile, loadProfile, mockProfileStore, setProfile } from "./profile.ts";
import type { FullProfile, Me } from "./types.ts";

export type SettingsData = { profile: FullProfile; me: Me; vapidKey: string | null; push: PushState };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export async function loadSettings(signal: AbortSignal): Promise<SettingsData> {
  if (isMock()) {
    const profile = clone(mockProfileStore());
    const me = clone(sample.me) as unknown as Me;
    return { profile, me, vapidKey: sample.vapidKey, push: await pushState() };
  }
  const o = { signal, mode: "load" as const };
  const [profile, me, key, push] = await Promise.all([
    api.get<{ profile: FullProfile }>("/api/profile", o).then((r) => r.profile),
    api.get<Me>("/api/auth/me", o),
    api.get<{ public_key: string }>("/api/push/vapid-public-key", o).then(
      (r) => r.public_key,
      () => null,
    ),
    pushState(),
  ]);
  setProfile(profile);
  return { profile, me, vapidKey: key, push };
}

export type ProfilePatch = Partial<Pick<FullProfile, "name" | "username" | "goals" | "units" | "notify_morning" | "notify_evening" | "muted" | "notify_streak_risk" | "notify_plan_ready">>;

export async function saveProfile(patch: ProfilePatch): Promise<FullProfile> {
  if (isMock()) {
    const p = Object.assign(mockProfileStore(), clone(patch));
    setProfile(p);
    return clone(p);
  }
  const r = await api.patch<{ profile: FullProfile }>("/api/profile", patch, { mode: "action" });
  setProfile(r.profile);
  return r.profile;
}

export async function uploadAvatar(base64: string, preview: string): Promise<FullProfile> {
  if (isMock()) {
    const p = mockProfileStore();
    p.avatar_key = `mock-${Date.now()}`;
    p.avatar_url = preview;
    setProfile(p);
    return clone(p);
  }
  const r = await api.put<{ avatar_key: string; avatar_url: string }>("/api/profile/avatar", { image: base64 }, { mode: "action" });
  const p = { ...(await loadProfile()), avatar_key: r.avatar_key, avatar_url: r.avatar_url };
  setProfile(p);
  return p;
}

export async function removeAvatar(): Promise<FullProfile> {
  if (isMock()) {
    const p = mockProfileStore();
    p.avatar_key = null;
    p.avatar_url = null;
    setProfile(p);
    return clone(p);
  }
  await api.del("/api/profile/avatar", { mode: "action" });
  const p = { ...(await loadProfile()), avatar_key: null, avatar_url: null };
  setProfile(p);
  return p;
}

export async function setPassword(password: string): Promise<void> {
  if (isMock()) return;
  await api.post("/api/auth/password", { password }, { mode: "action" });
}

/** 8.35 (BH-21): this device only. POST /api/auth/logout; the page then goes to `/`. */
export async function signOut(): Promise<void> {
  if (isMock()) return;
  await api.post("/api/auth/logout", undefined, { mode: "action" });
  forgetProfile();
}

export async function signOutEverywhere(): Promise<number> {
  if (isMock()) return 2;
  const r = await api.post<{ sessions_ended: number }>("/api/auth/logout-all", undefined, { mode: "action" });
  forgetProfile();
  return r.sessions_ended;
}

/** "confidence-export-2026-09-23.json". */
export function exportName(now = new Date()): string {
  return `confidence-export-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json`;
}

/** GET /api/export, handed to the browser as a download. */
export async function exportData(): Promise<void> {
  const blob = isMock()
    ? new Blob([JSON.stringify({ exported_at: new Date().toISOString(), user_id: sample.me.user.id, tables: { users: [sample.me.user], profiles: [mockProfileStore()] } }, null, 2)], {
        type: "application/json",
      })
    : await api.get<Blob>("/api/export", { mode: "action", as: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exportName();
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function deleteAccount(): Promise<void> {
  if (isMock()) return;
  await api.del("/api/account", { body: { confirm: "DELETE" }, mode: "action" });
  forgetProfile();
}
