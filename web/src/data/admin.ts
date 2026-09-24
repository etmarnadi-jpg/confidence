// Data for Admin `/admin` (10.23, §8.28). The admin's own session (`is_admin`);
// for anyone else the API answers 403 and the screen shows the 404 screen (§1.4).
// Reads: GET /api/admin/overview (with storage, R10), GET /api/admin/users,
// GET /api/admin/invites. Writes: PATCH /api/admin/settings { invite_only },
// POST /api/admin/invites { max_uses }.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { AdminInvite, AdminOverview, AdminUser } from "./types.ts";

export type AdminData = { overview: AdminOverview; users: AdminUser[]; invites: AdminInvite[] };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

let mock: AdminData | null = null;
let seq = 0;

function store(): AdminData {
  if (!mock) mock = { overview: clone(sample.adminOverview), users: clone(sample.adminUsers.items), invites: clone(sample.adminInvites.items) };
  return mock;
}

/** §8.28: ONLINE only when both models are online. */
export function sparkOnline(o: Pick<AdminOverview, "text_model" | "vision_model">): boolean {
  return o.text_model === "online" && o.vision_model === "online";
}

export async function loadAdmin(signal: AbortSignal): Promise<AdminData> {
  if (isMock()) return clone(store());
  const o = { signal, mode: "load" as const };
  // The overview first: a normal user's 403 shows the 404 screen without two more calls.
  const overview = await api.get<AdminOverview>("/api/admin/overview", o);
  const [users, invites] = await Promise.all([api.get<{ items: AdminUser[] }>("/api/admin/users?limit=50", o), api.get<{ items: AdminInvite[] }>("/api/admin/invites", o)]);
  return { overview, users: users.items, invites: invites.items };
}

export async function setInviteOnly(on: boolean): Promise<boolean> {
  if (isMock()) {
    store().overview.invite_only = on;
    return on;
  }
  return (await api.patch<{ invite_only: boolean }>("/api/admin/settings", { invite_only: on }, { mode: "action" })).invite_only;
}

export async function makeInvite(maxUses: number): Promise<{ invite: AdminInvite; link: string }> {
  if (isMock()) {
    const code = `NEW-${String(++seq).padStart(3, "0")}`;
    const invite: AdminInvite = { id: `i-new${seq}`, code, owner_user_id: null, owner_username: null, uses: 0, max_uses: maxUses, expires_at: null, disabled: 0, created_at: new Date().toISOString() };
    store().invites.unshift(invite);
    return { invite: clone(invite), link: `${location.origin}/?invite=${code}` };
  }
  return api.post<{ invite: AdminInvite; link: string }>("/api/admin/invites", { max_uses: maxUses }, { mode: "action" });
}

export async function loadInvites(): Promise<AdminInvite[]> {
  if (isMock()) return clone(store().invites);
  return (await api.get<{ items: AdminInvite[] }>("/api/admin/invites", { mode: "action" })).items;
}
