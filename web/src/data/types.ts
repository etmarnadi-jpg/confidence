// The API shapes the Phase C screens read (app/API.md is the source of truth).

export type Slot = "morning" | "afternoon" | "evening";
export const SLOTS: Slot[] = ["morning", "afternoon", "evening"];

export type Recurrence = "none" | "daily" | "weekdays" | "weekly";

export type Task = {
  id: string;
  date: string;
  slot: Slot;
  title: string;
  one_line: string;
  why: string;
  minutes: number;
  xp: number;
  icon: string;
  kind: string;
  goal: string | null;
  position: number;
  task_key: string | null;
  custom: boolean;
  recurrence: Recurrence;
  status: "todo" | "done" | "skipped" | string;
  journal?: string;
};

export type Rank = {
  level: number;
  rank_name: string;
  motto: string;
  xp_total: number;
  next_rank: string | null;
  xp_to_next: number;
  pct: number;
};

export type Bars4 = { fitness: number | null; mindset: number | null; social: number | null; looks: number | null };

export type ProgramInfo = {
  program: { slug: string; name: string; days: number; goal: string; description: string; started_on: string };
  day: number;
  days: number;
  pct: number;
} | null;

export type PlanToday = {
  date: string;
  week_start: string;
  plan_id: string;
  source: string;
  focus_label: string | null;
  focus_pct: number | null;
  completion_pct: number;
  week: Array<{ date: string; done_pct: number }>;
  slots: Record<Slot, Task[]>;
  program: ProgramInfo;
  rank: Rank;
  streak: number;
  confidence: { score: number | null; delta_vs_last_week: number | null; bars: Bars4 | null };
  week_totals: { streak_days: number; xp_this_week: number; workouts_done: number; workouts_goal: number; focus_minutes: number };
};

export type Quest = {
  key: string;
  title: string;
  description: string | null;
  metric: string;
  target: number;
  progress: number;
  xp: number;
  completed_at: string | null;
  custom: boolean;
};

export type Quests = { week_start: string; items: Quest[]; max_active: number };

export type RankRow = { level: number; name: string; min_xp: number; motto: string; reached: boolean; current: boolean };

export type Xp = {
  total: number;
  level: number;
  rank_name: string;
  motto: string;
  next_rank: string | null;
  xp_to_next: number;
  pct: number;
  ranks: RankRow[];
};

export type BadgeItem = { key: string; name: string; description: string; category: string; earned_at: string | null };
export type Badges = { items: BadgeItem[]; earned: number; total: number };

export type Streak = { current: number; longest: number; last_active_date: string | null; freeze_available: boolean; freezes_used: number };

export type CalendarMonth = { month: string; days: Array<{ date: string; tasks_done: number; active: boolean; frozen: boolean }> };

export type CompleteResult = {
  task: Task;
  xp_awarded: number;
  xp_total: number;
  rank: Rank;
  streak: number;
  quests_advanced: Array<{ key: string; title: string; progress: number; target: number; completed: boolean; xp_awarded: number }>;
  badges_earned: Array<{ key: string; name: string; xp_awarded: number }>;
  level_up: boolean;
};

export type Profile = {
  name: string | null;
  username: string | null;
  units: "metric" | "imperial";
  timezone: string;
  muted: boolean;
  confidence_score: number | null;
  [k: string]: unknown;
};

export type Me = {
  user: { id: string; email: string; username: string | null; age_confirmed: boolean; is_admin: boolean; created_at: string };
  profile: Profile;
  onboarding: { has_answers: boolean; has_score: boolean };
};
