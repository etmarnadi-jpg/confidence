// Data for Today `/app` (10.4) and the task sheet (10.5, §8.2, §8.24).
// Reads: GET /api/plan/today (R2), GET /api/quests, GET /api/xp.
// Writes: POST /api/tasks/:id/complete|uncomplete|skip, POST /api/tasks,
// PATCH /api/tasks/:id, DELETE /api/tasks/:id?scope=one|series, PUT /api/tasks/reorder.
// `?mock=1` keeps a copy of src/mock.ts in memory and changes it the way the
// server would, so every button works without the API.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { CompleteResult, PlanToday, Quests, Recurrence, Slot, Task, Xp } from "./types.ts";
import { SLOTS } from "./types.ts";

export type TodayData = { plan: PlanToday; quests: Quests; xp: Xp };

// ------------------------------------------------------------------ mock store

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let store: TodayData | null = null;
let seq = 0;

function mockStore(): TodayData {
  if (!store) store = { plan: clone(sample.planToday) as PlanToday, quests: clone(sample.quests) as Quests, xp: sample.xpFor(2340) as Xp };
  return store;
}

function allTasks(p: PlanToday): Task[] {
  return SLOTS.flatMap((s) => p.slots[s]);
}

function findTask(id: string): Task {
  const t = allTasks(mockStore().plan).find((x) => x.id === id);
  if (!t) throw new Error("not found");
  return t;
}

/** round(done / all * 100), as the server's donePct. */
export function donePct(tasks: Task[]): number {
  if (!tasks.length) return 0;
  return Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100);
}

function rankOf(total: number) {
  const x = sample.xpFor(total);
  return { level: x.level, rank_name: x.rank_name, motto: x.motto, xp_total: total, next_rank: x.next_rank, xp_to_next: x.xp_to_next, pct: x.pct };
}

// ------------------------------------------------------------------ reads

export async function loadToday(signal: AbortSignal): Promise<TodayData> {
  if (isMock()) return clone(mockStore());
  const [plan, quests, xp] = await Promise.all([
    api.get<PlanToday>("/api/plan/today", { signal, mode: "load" }),
    api.get<Quests>("/api/quests", { signal, mode: "load" }),
    api.get<Xp>("/api/xp", { signal, mode: "load" }),
  ]);
  return { plan, quests, xp };
}

/** The journal entry already written for a task (GET /api/journal for its date). */
export async function loadJournal(task: Task): Promise<string> {
  if (task.journal) return task.journal;
  if (isMock()) return "";
  const r = await api.get<{ items: Array<{ plan_task_id: string | null; body: string }> }>(`/api/journal?from=${task.date}&to=${task.date}`, { mode: "action" });
  return r.items.find((i) => i.plan_task_id === task.id)?.body ?? "";
}

// ------------------------------------------------------------------ writes

export async function completeTask(task: Task, journal?: string): Promise<CompleteResult> {
  const body = journal && journal.trim() ? { journal: journal.trim() } : {};
  if (!isMock()) return api.post<CompleteResult>(`/api/tasks/${task.id}/complete`, body, { mode: "action" });
  const s = mockStore();
  const t = findTask(task.id);
  const first = t.status !== "done";
  t.status = "done";
  if (journal) t.journal = journal;
  const award = first ? t.xp : 0;
  const before = s.xp.level;
  s.xp = sample.xpFor(s.xp.total + award) as Xp;
  const advanced = s.quests.items
    .filter((q) => q.metric === "tasks" && !q.completed_at && first)
    .map((q) => {
      q.progress = Math.min(q.target, q.progress + 1);
      if (q.progress >= q.target) q.completed_at = new Date().toISOString();
      return { key: q.key, title: q.title, progress: q.progress, target: q.target, completed: !!q.completed_at, xp_awarded: 0 };
    });
  return { task: clone(t), xp_awarded: award, xp_total: s.xp.total, rank: rankOf(s.xp.total), streak: s.plan.streak, quests_advanced: advanced, badges_earned: [], level_up: s.xp.level > before };
}

export async function uncompleteTask(task: Task): Promise<{ task: Task; xp_total: number }> {
  if (!isMock()) return api.post(`/api/tasks/${task.id}/uncomplete`, undefined, { mode: "action" });
  const t = findTask(task.id);
  t.status = "todo";
  return { task: clone(t), xp_total: mockStore().xp.total };
}

export async function skipTask(task: Task): Promise<{ task: Task }> {
  if (!isMock()) return api.post(`/api/tasks/${task.id}/skip`, undefined, { mode: "action" });
  const t = findTask(task.id);
  t.status = "skipped";
  return { task: clone(t) };
}

export type TaskFields = { title: string; slot: Slot; xp: number; minutes: number };

export async function createTask(date: string, f: TaskFields, recurrence: Recurrence): Promise<{ tasks: Task[] }> {
  const body = { title: f.title.trim(), minutes: f.minutes, slot: f.slot, xp: f.xp, date, recurrence };
  if (!isMock()) return api.post(`/api/tasks`, body, { mode: "action" });
  const p = mockStore().plan;
  const t: Task = {
    id: `new${++seq}`,
    date,
    slot: f.slot,
    title: body.title,
    one_line: "",
    why: "",
    minutes: f.minutes,
    xp: f.xp,
    icon: "star",
    kind: "do",
    goal: null,
    position: p.slots[f.slot].length,
    task_key: null,
    custom: true,
    recurrence,
    status: "todo",
  };
  p.slots[f.slot].push(t);
  return { tasks: [clone(t)] };
}

export async function patchTask(task: Task, changes: Partial<TaskFields>): Promise<{ task: Task }> {
  if (!isMock()) return api.patch(`/api/tasks/${task.id}`, changes, { mode: "action" });
  const p = mockStore().plan;
  const t = findTask(task.id);
  if (changes.slot && changes.slot !== t.slot) {
    p.slots[t.slot] = p.slots[t.slot].filter((x) => x.id !== t.id);
    t.position = p.slots[changes.slot].length;
    p.slots[changes.slot].push(t);
  }
  Object.assign(t, changes);
  return { task: clone(t) };
}

export async function deleteTask(task: Task, scope: "one" | "series"): Promise<void> {
  if (!isMock()) {
    await api.del(`/api/tasks/${task.id}${scope === "series" ? "?scope=series" : ""}`, { mode: "action" });
    return;
  }
  const p = mockStore().plan;
  p.slots[task.slot] = p.slots[task.slot].filter((x) => x.id !== task.id);
}

export async function reorderSlot(date: string, slot: Slot, ids: string[]): Promise<{ tasks: Task[] }> {
  if (!isMock()) return api.put(`/api/tasks/reorder`, { date, slot, ids }, { mode: "action" });
  const p = mockStore().plan;
  const byId = new Map(p.slots[slot].map((t) => [t.id, t]));
  p.slots[slot] = ids.map((id, i) => ({ ...byId.get(id)!, position: i }));
  return { tasks: clone(p.slots[slot]) };
}
