// Data for Focus `/app/focus` (10.10, §8.27) and the focus session
// `/app/focus/live` (10.11, §8.5).
// Reads: GET /api/focus/settings, GET /api/focus/journey, GET /api/focus/sessions
// (R4 `result`), this browser's push subscription (pushManager.getSubscription()).
// Writes: PATCH /api/focus/settings; POST /api/focus/sessions, .../heartbeat,
// .../finish, .../abandon, .../breaks.
import { ApiFailure, api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { FocusBreak, FocusFinish, FocusSession, FocusSettings, Journey } from "./types.ts";

export type FocusData = { settings: FocusSettings; journey: Journey; sessions: FocusSession[]; pushOn: boolean };

export const LENGTHS = [25, 50, 90] as const;

/** True when this browser has a push subscription (§8.27). */
export async function hasPush(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    return !!sub;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ mock store

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockSettings: FocusSettings | null = null;
let mockSessions: FocusSession[] | null = null;
let mockJourney: Journey | null = null;
let seq = 0;

function ms() {
  if (!mockSettings) mockSettings = clone(sample.focusSettings.settings);
  if (!mockSessions) mockSessions = clone(sample.focusSessions.items);
  if (!mockJourney) mockJourney = clone(sample.focusJourney);
  return { settings: mockSettings, sessions: mockSessions, journey: mockJourney };
}

// ------------------------------------------------------------------ Focus screen

export async function loadFocus(signal: AbortSignal): Promise<FocusData> {
  if (isMock()) return clone({ ...ms(), pushOn: false });
  const o = { signal, mode: "load" as const };
  const [s, journey, sessions, pushOn] = await Promise.all([
    api.get<{ settings: FocusSettings }>("/api/focus/settings", o),
    api.get<Journey>("/api/focus/journey", o),
    api.get<{ items: FocusSession[] }>("/api/focus/sessions?limit=20", o),
    hasPush(),
  ]);
  return { settings: s.settings, journey, sessions: sessions.items, pushOn };
}

export async function saveFocusSettings(patch: Partial<FocusSettings>): Promise<FocusSettings> {
  if (!isMock()) return (await api.patch<{ settings: FocusSettings }>("/api/focus/settings", patch, { mode: "action" })).settings;
  Object.assign(ms().settings, patch);
  return clone(ms().settings);
}

// ------------------------------------------------------------------ the live session

export type Started = { session: FocusSession; journey: Journey | null };

/** The running session, if there is one (GET /api/focus/sessions). */
async function runningSession(signal: AbortSignal, id?: string): Promise<FocusSession | null> {
  const list = await api.get<{ items: FocusSession[] }>("/api/focus/sessions?limit=10", { signal, mode: "load" });
  return list.items.find((x) => (id ? x.id === id : x.status === "running")) ?? null;
}

/**
 * POST /api/focus/sessions; a 409 (one already running) carries on with that one.
 * `fromHistory` (BH-07: Back, Forward or a reload, not a Start tap): never starts a
 * session; carries on with a running one, else null (the screen goes to Focus).
 */
export async function startFocus(length: number | null, signal: AbortSignal, fromHistory = false): Promise<Started | null> {
  if (isMock() && fromHistory) return null;
  if (isMock()) {
    const now = new Date().toISOString();
    const len = length ?? ms().settings.default_length;
    const session: FocusSession = {
      id: `f-live${++seq}`,
      length_min: len,
      date: sample.MOCK_TODAY,
      started_at: now,
      ended_at: null,
      status: "running",
      elapsed_seconds: 0,
      visible_seconds: 0,
      visible_pct: 0,
      ends_at: new Date(Date.now() + len * 60_000).toISOString(),
      xp_awarded: 0,
      exercises_done: 0,
    };
    ms().sessions.unshift({ ...session, result: "running" });
    return { session, journey: clone(ms().journey) };
  }
  const journey = api.get<Journey>("/api/focus/journey", { signal, mode: "load" }).catch(() => null);
  if (fromHistory) {
    const s = await runningSession(signal);
    return s ? { session: s, journey: await journey } : null;
  }
  try {
    const r = await api.post<{ session: FocusSession }>("/api/focus/sessions", length ? { length_min: length } : {}, { signal, mode: "load" });
    return { session: r.session, journey: await journey };
  } catch (e) {
    const running = e instanceof ApiFailure && e.status === 409 ? (e.body?.session_id as string | undefined) : undefined;
    if (!running) throw e;
    const s = await runningSession(signal, running);
    if (!s) throw e;
    return { session: s, journey: await journey };
  }
}

export async function heartbeat(id: string, visible: boolean): Promise<void> {
  if (isMock()) return;
  await api.post(`/api/focus/sessions/${id}/heartbeat`, { visible }, { mode: "action" });
}

/** Sample mode: the session counts as done unless the page was hidden. */
let mockHidden = false;
export function mockSawHidden() {
  mockHidden = true;
}

function mockEnd(id: string, patch: Partial<FocusSession>) {
  const s = ms().sessions.find((x) => x.id === id);
  if (s) Object.assign(s, patch);
}

export async function finishFocus(id: string): Promise<FocusFinish> {
  if (!isMock()) return api.post<FocusFinish>(`/api/focus/sessions/${id}/finish`, {}, { mode: "action" });
  const done = !mockHidden;
  mockHidden = false;
  mockEnd(id, { status: done ? "done" : "failed", result: done ? "done" : "left_early", xp_awarded: done ? 30 : 0, ended_at: new Date().toISOString() });
  const s = ms().sessions.find((x) => x.id === id)!;
  return { session: clone(s), result: done ? "done" : "failed", reason: done ? null : "not_visible", xp_awarded: done ? 30 : 0, xp_breakdown: { focus: done ? 30 : 0, quests: 0, badges: 0 }, xp_total: 2340, level_up: false };
}

export async function abandonFocus(id: string): Promise<void> {
  if (!isMock()) {
    await api.post(`/api/focus/sessions/${id}/abandon`, undefined, { mode: "action" });
    return;
  }
  mockEnd(id, { status: "failed", result: "left_early", ended_at: new Date().toISOString() });
}

export type BreakBody = { kind: "pushups"; reps: number } | { kind: "breathing"; seconds: number };

export async function takeBreak(id: string, body: BreakBody): Promise<FocusBreak> {
  if (!isMock()) return api.post<FocusBreak>(`/api/focus/sessions/${id}/breaks`, body, { mode: "action" });
  mockEnd(id, { status: "broken", result: "break", xp_awarded: 10, exercises_done: 1, ended_at: new Date().toISOString() });
  const j = ms().journey;
  j.today_exercises += 1;
  j.total_exercises += 1;
  const s = ms().sessions.find((x) => x.id === id)!;
  return {
    break: { id: `b${++seq}`, kind: body.kind, reps: body.kind === "pushups" ? body.reps : null, seconds: body.kind === "breathing" ? body.seconds : null, xp_awarded: 10 },
    session: clone(s),
    break_until: new Date(Date.now() + 15 * 60_000).toISOString(),
    xp_awarded: 10,
    xp_total: 2350,
    level_up: false,
  };
}
