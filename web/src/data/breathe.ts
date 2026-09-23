// Data for Breathing `/app/breathe` (10.12). Reads the task when opened from one
// (`?task=<id>`, GET /api/plan/today); writes POST /api/breathing/sessions
// { pattern, minutes, plan_task_id? } when a session ends. With a task, the
// server marks the task done and pays the task's own XP.
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { BreathPattern, BreathingResult, PlanToday, Task } from "./types.ts";
import { SLOTS } from "./types.ts";

export async function loadBreatheTask(id: string | null, signal: AbortSignal): Promise<Task | null> {
  if (!id) return null;
  const plan = isMock() ? (sample.planToday as PlanToday) : await api.get<PlanToday>("/api/plan/today", { signal, mode: "load" });
  return SLOTS.flatMap((s) => plan.slots[s] ?? []).find((t) => t.id === id) ?? null;
}

export async function saveBreathing(pattern: BreathPattern, minutes: number, taskId: string | null): Promise<BreathingResult> {
  const body = taskId ? { pattern, minutes, plan_task_id: taskId } : { pattern, minutes };
  if (!isMock()) return api.post<BreathingResult>("/api/breathing/sessions", body, { mode: "action" });
  const task = taskId ? ((SLOTS.flatMap((s) => sample.planToday.slots[s]).find((t) => t.id === taskId) ?? null) as Task | null) : null;
  const xp = task ? task.xp : 10;
  return {
    session: { id: "b-mock", pattern, minutes, date: sample.MOCK_TODAY, plan_task_id: taskId, xp_awarded: xp },
    task: task ? { ...task, status: "done" } : null,
    xp_awarded: xp,
    xp_breakdown: { task: task ? xp : 0, breathing: task ? 0 : 10, streak: 0, quests: 0, badges: 0 },
    xp_total: 2340 + xp,
    level_up: false,
  };
}
