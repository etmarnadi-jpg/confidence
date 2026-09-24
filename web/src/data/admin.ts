// Data for Admin `/admin` (10.23, §8.28, 8.37 owner dashboard). The API lets in the
// admin's own session (`is_admin`) or the owner password's `adm` cookie. Without either,
// the screen is the lock tile (8.37), not the 404 screen, so every call here is a
// "probe" call: a 401 or 403 never redirects; it means "locked".
// Reads: GET /api/admin/overview, GET /api/admin/users (100 a page, `cursor`),
// GET /api/admin/invites. Writes: POST /api/admin/unlock { password }, POST
// /api/admin/lock, PATCH /api/admin/settings { invite_only }, POST /api/admin/invites
// { max_uses }.
import { api, ApiFailure, type Failure } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { AdminInvite, AdminOverview, AdminUser } from "./types.ts";

export type AdminData = { overview: AdminOverview; users: AdminUser[]; next_cursor: string | null; invites: AdminInvite[] };
/** What /admin shows: the lock tile, or the dashboard. */
export type AdminLoad = { locked: true } | ({ locked: false } & AdminData);

/** 8.37: the Users table's page. */
export const USERS_PAGE = 100;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const PROBE = { mode: "probe" as const };

let mock: AdminData | null = null;
let seq = 0;

function store(): AdminData {
  if (!mock) mock = { overview: clone(sample.adminOverview), users: clone(sample.adminUsers.items), next_cursor: null, invites: clone(sample.adminInvites.items) };
  return mock;
}

/** §8.28: ONLINE only when both models are online. */
export function sparkOnline(o: Pick<AdminOverview, "text_model" | "vision_model">): boolean {
  return o.text_model === "online" && o.vision_model === "online";
}

/** A 401 (no session, no cookie) or a 403 (a normal user's session): the lock tile. */
export function isLocked(ui: Failure): boolean {
  return ui.kind === "signed_out" || ui.kind === "notfound";
}

export async function loadAdmin(signal: AbortSignal): Promise<AdminLoad> {
  if (isMock()) return { locked: false, ...clone(store()) };
  const o = { signal, ...PROBE };
  let overview: AdminOverview;
  // The overview first: without access, one call and the lock tile.
  try {
    overview = await api.get<AdminOverview>("/api/admin/overview", o);
  } catch (e) {
    if (e instanceof ApiFailure && isLocked(e.ui)) return { locked: true };
    throw e;
  }
  const [users, invites] = await Promise.all([
    api.get<{ items: AdminUser[]; next_cursor: string | null }>(`/api/admin/users?limit=${USERS_PAGE}`, o),
    api.get<{ items: AdminInvite[] }>("/api/admin/invites", o),
  ]);
  return { locked: false, overview, users: users.items, next_cursor: users.next_cursor ?? null, invites: invites.items };
}

/** The next page of users (Quiet "Show more"). */
export async function moreUsers(cursor: string): Promise<{ items: AdminUser[]; next_cursor: string | null }> {
  if (isMock()) return { items: [], next_cursor: null };
  const r = await api.get<{ items: AdminUser[]; next_cursor: string | null }>(`/api/admin/users?limit=${USERS_PAGE}&cursor=${encodeURIComponent(cursor)}`, PROBE);
  return { items: r.items, next_cursor: r.next_cursor ?? null };
}

/** 8.37: the owner password. Resolves on 200 (the `adm` cookie is set); a wrong one throws a 401 ("signed_out"). */
export async function unlock(password: string): Promise<void> {
  if (isMock()) return;
  await api.post("/api/admin/unlock", { password }, PROBE);
}

/** 8.37: clears the `adm` cookie. */
export async function lock(): Promise<void> {
  if (isMock()) return;
  await api.post("/api/admin/lock", undefined, PROBE);
}

export async function setInviteOnly(on: boolean): Promise<boolean> {
  if (isMock()) {
    store().overview.invite_only = on;
    return on;
  }
  return (await api.patch<{ invite_only: boolean }>("/api/admin/settings", { invite_only: on }, PROBE)).invite_only;
}

export async function makeInvite(maxUses: number): Promise<{ invite: AdminInvite; link: string }> {
  if (isMock()) {
    const code = `NEW-${String(++seq).padStart(3, "0")}`;
    const invite: AdminInvite = { id: `i-new${seq}`, code, owner_user_id: null, owner_username: null, uses: 0, max_uses: maxUses, expires_at: null, disabled: 0, created_at: new Date().toISOString() };
    store().invites.unshift(invite);
    return { invite: clone(invite), link: `${location.origin}/?invite=${code}` };
  }
  return api.post<{ invite: AdminInvite; link: string }>("/api/admin/invites", { max_uses: maxUses }, PROBE);
}

export async function loadInvites(): Promise<AdminInvite[]> {
  if (isMock()) return clone(store().invites);
  return (await api.get<{ items: AdminInvite[] }>("/api/admin/invites", PROBE)).items;
}
