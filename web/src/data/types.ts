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
  /** Calendar K added `tasks` and `done` (a cached answer from before may lack them). */
  week: Array<{ date: string; done_pct: number; tasks?: number; done?: number }>;
  slots: Record<Slot, Task[]>;
  /** Calendar K: the day the account was made, in the user's time zone. */
  joined_on?: string | null;
  program: ProgramInfo;
  rank: Rank;
  streak: number;
  confidence: { score: number | null; delta_vs_last_week: number | null; bars: Bars4 | null };
  week_totals: { streak_days: number; xp_this_week: number; workouts_done: number; workouts_goal: number; focus_minutes: number };
};

/** Calendar K: GET /api/plan/day. Past days are the record, future days only planned. */
export type DayStatus = "done" | "skipped" | "missed" | "todo" | "planned";
export type DayTask = Omit<Task, "status"> & { status: DayStatus; xp_earned: number };
export type DaySummary = { tasks: number; done: number; skipped: number; missed: number; xp_planned: number; xp_earned: number; done_pct: number };
export type When = "past" | "today" | "future";
export type PlanDay = {
  date: string;
  today: string;
  when: When;
  week_start: string;
  joined_on: string | null;
  before_joined: boolean;
  range: { from: string; to: string };
  plan: { id: string; source: string; focus_label: string | null; focus_pct: number | null } | null;
  week: Array<DaySummary & { date: string; when: When; before_joined: boolean }>;
  slots: Record<Slot, DayTask[]>;
  summary: DaySummary;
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
  user: { id: string; email: string; username: string | null; age_confirmed: boolean; age_band?: "13_17" | "18_plus" | null; is_admin: boolean; created_at: string };
  profile: Profile;
  onboarding: { has_answers: boolean; has_score: boolean };
};

// ---------------------------------------------------------------------------
// Phase D: Train, live workout, picker, Focus, focus live, Breathing (API.md §4.9, §4.10).

export type ExerciseKind = "reps" | "time" | "distance";

export type Exercise = {
  key: string;
  name: string;
  muscle_group: string;
  secondary_muscles: string[];
  equipment: string;
  kind: ExerciseKind;
  bodyweight: boolean;
};

export type RoutineExercise = {
  exercise_key: string;
  position: number;
  target_sets: number;
  target_reps: number;
  target_weight_kg: number | null;
  rest_seconds: number;
  name: string;
};

export type Routine = {
  id: string;
  name: string;
  notes: string | null;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
  exercises: RoutineExercise[];
};

export type Workout = {
  id: string;
  routine_id: string | null;
  date: string;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  total_volume_kg: number | null;
  total_sets: number | null;
  status: "open" | "finished" | string;
  duration_min: number | null;
};

export type WorkoutSet = {
  id: string;
  exercise_key: string;
  name: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  seconds: number | null;
  is_pr: boolean;
};

export type Best = { exercise_key: string; name: string; weight_kg: number; reps: number };

export type WorkoutStats = {
  weeks: string[];
  weekly_volume: Array<{ week_start: string; volume_kg: number; workouts: number; sets: number }>;
  by_muscle: Record<string, { sets: number; volume_kg: number }>;
  bests: Best[];
};

export type WorkoutCalendar = { month: string; days: Array<{ date: string; workouts: number; volume_kg: number; sets: number }>; total: number };

export type WeightEntry = { id: string; date: string; weight_kg: number };
export type Bodyweight = { from: string; to: string; items: WeightEntry[]; latest: WeightEntry | null };

export type PhotoKind = "physique" | "posture" | "outfit";
export type ProgressPhotoItem = {
  id: string;
  kind: PhotoKind | string;
  taken_on: string;
  note: string | null;
  created_at: string;
  mime: string;
  bytes: number;
  url: string | null;
  expires_at: string;
};

export type FinishResult = {
  workout: Workout;
  totals: { volume_kg: number; sets: number; exercises: number; duration_min: number };
  prs: unknown[];
  sets: WorkoutSet[];
  xp_awarded: number;
  xp_breakdown: { workout: number; quests: number; badges: number };
  xp_total: number;
  rank: Rank;
  quests_advanced: CompleteResult["quests_advanced"];
  badges_earned: CompleteResult["badges_earned"];
  level_up: boolean;
};

export type FocusSettings = { daily_goal: number; default_length: 25 | 50 | 90 | number };

export type FocusSession = {
  id: string;
  length_min: number;
  date: string;
  started_at: string;
  ended_at: string | null;
  status: "running" | "done" | "failed" | "broken" | string;
  elapsed_seconds: number;
  visible_seconds: number;
  visible_pct: number;
  ends_at: string;
  xp_awarded: number;
  exercises_done: number;
  result?: "done" | "left_early" | "break" | "running" | string;
};

export type Journey = {
  today_exercises: number;
  goal: number;
  total_exercises: number;
  streak_days: number;
  encouragement: string;
  last_exercise_at: string | null;
};

export type FocusFinish = {
  session: FocusSession;
  result: "done" | "failed" | "broken" | string;
  reason: string | null;
  xp_awarded: number;
  xp_breakdown?: { focus: number; quests: number; badges: number };
  xp_total: number;
  level_up: boolean;
};

export type FocusBreak = {
  break: { id: string; kind: "pushups" | "breathing"; reps: number | null; seconds: number | null; xp_awarded: number };
  session: FocusSession;
  break_until: string;
  xp_awarded: number;
  xp_total: number;
  level_up: boolean;
};

export type BreathPattern = "box" | "478" | "coherence";

export type BreathingResult = {
  session: { id: string; pattern: BreathPattern; minutes: number; date: string; plan_task_id: string | null; xp_awarded: number };
  task: Task | null;
  xp_awarded: number;
  xp_breakdown: { task: number; breathing: number; streak: number; quests: number; badges: number };
  xp_total: number;
  level_up: boolean;
};

// ---------------------------------------------------------------------------
// Phase E: coach, scans, voice, chat, recipes, stats (app/API.md §4.11, §4.13).

export type ScanKind = "physique" | "food" | "posture" | "outfit";
export const SCAN_KINDS: ScanKind[] = ["physique", "food", "posture", "outfit"];

export type PhysiqueResult = {
  overall: number;
  body_fat_range: string;
  strengths: string[];
  priorities: string[];
  four_week_focus: string;
  disclaimer?: string;
};
export type FoodResult = {
  items: Array<{ name: string; grams: number; calories: number }>;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence?: string;
  tip: string;
  disclaimer?: string;
};
export type PostureResult = {
  issues: Array<{ name: string; severity: "mild" | "moderate" | "marked" | string; likely_causes: string[] }>;
  exercises: Array<{ name: string; reps_or_time: string; how?: string }>;
  daily_habit: string;
  disclaimer?: string;
};
export type OutfitPart = { score: number | null; note: string };
export type OutfitResult = {
  score: number;
  fit: OutfitPart;
  colour: OutfitPart;
  proportion: OutfitPart;
  footwear: OutfitPart | null;
  changes: string[];
  keep: string;
  occasion?: string;
  disclaimer?: string;
};
export type ScanResult = PhysiqueResult | FoodResult | PostureResult | OutfitResult;

export type ScanPhoto = { id: string; url: string };

/** One scan as the screens use it: from a POST answer or GET /api/coach/scans/:id. */
export type Scan = {
  id: string;
  kind: ScanKind;
  created_at: string;
  saved: boolean;
  input_text: string | null;
  summary: string;
  result: ScanResult;
  photos: ScanPhoto[];
};

/** POST /api/coach/scan/<kind>. */
export type ScanAnswer = {
  scan_id: string;
  kind: ScanKind;
  result: ScanResult;
  summary: string;
  saved: boolean;
  photos: ScanPhoto[];
  xp_awarded: number;
};

export type UsageMetric = "scan" | "chat" | "voice" | "plan_regen" | "recipe";
export type Usage = { date: string; usage: Record<UsageMetric, { used: number; limit: number; left: number }> };

export type VoicePrompt = { key: string; text: string; seconds: number; category: string };
export type VoiceResult = {
  clarity: number;
  pace_wpm: number;
  filler_count: number;
  fillers: string[];
  confidence: number;
  fixes: string[];
  better_version: string;
};
export type VoiceAnswer = { session_id: string; result: VoiceResult; transcript: string; ms?: number };

export type Thread = { id: string; title: string | null; last_message_at: string | null; created_at: string };
export type ThreadMessage = { id: string; role: "user" | "assistant"; content: string; tokens: number | null; created_at: string };

export type RecipeGoal = "cut" | "maintain" | "bulk";
export type Recipe = {
  name: string;
  minutes: number;
  ingredients: string[];
  steps: string[];
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  calories: number;
};
export type RecipeAnswer = { recipe_id: string; result: { recipes: Recipe[] }; ingredients_seen: string[] };
export type SavedRecipes = { id: string; ingredients: string; goal: RecipeGoal | string; saved: boolean; created_at: string; result: { recipes: Recipe[] } };

export type StatsOverview = {
  today: string;
  weeks: string[];
  confidence: Array<{ week_start: string; score: number | null; bars?: Bars4 | null }>;
  completion_pct: Array<{ week_start: string; pct: number | null; done: number; tasks: number }>;
  xp_per_week: Array<{ week_start: string; xp: number }>;
  workouts_per_week: Array<{ week_start: string; count: number }>;
  calories_per_day: Array<{ date: string; calories: number }>;
  scans: Array<{ id: string; kind: ScanKind; created_at: string; score: number | null; calories: number | null; summary: string; saved: boolean }>;
};

export type XpInfo = { total: number; level: number; rank_name: string; motto: string; next_rank: string | null; xp_to_next: number; pct: number };

// ---------------------------------------------------------------------------
// Phase F: You, Friends, Challenges, Settings, Admin (app/API.md §4.2, §4.3, §4.12, §4.14, §4.15).

export type FullProfile = Profile & {
  avatar_key: string | null;
  avatar_url: string | null;
  goals: string[];
  height_cm: number | null;
  weight_kg: number | null;
  notify_morning: string;
  notify_evening: string;
  notify_streak_risk: boolean;
  notify_plan_ready: boolean;
  minutes_per_day: number | null;
};

export type Invite = { code: string; link: string; uses: number; max_uses: number };

export type Friend = { id: string; username: string | null; rank_name: string; xp_week: number; since: string };
export type FriendRequest = { id: string; username: string | null; requested_at: string };
export type FriendsList = { friends: Friend[]; pending_in: FriendRequest[]; pending_out: FriendRequest[]; blocked: Array<{ id: string; username: string | null }> };

export type FriendsBoard = {
  week_start: string;
  items: Array<{ position: number; id: string; username: string | null; me: boolean; xp_week: number; rank_name: string }>;
};
export type GlobalBoard = { items: Array<{ username: string | null; rank_name: string; xp: number }> };

export type Challenge = {
  id: string;
  quest_key: string;
  title: string;
  metric: string;
  target: number;
  week_start: string;
  status: "pending" | "active" | "done" | "declined" | string;
  direction: "sent" | "received";
  me: { progress: number };
  opponent: { id: string; username: string | null; progress: number };
  /** Who won a finished challenge, from my side (BH-02); null until it is done. */
  winner: "me" | "opponent" | "tie" | null;
  xp_awarded: number;
  settled_at: string | null;
  created_at: string;
};
export type Challenges = { active: Challenge[]; pending: Challenge[]; history: Challenge[] };

export type AdminOverview = {
  users: number;
  signups_7d: number;
  /** 8.37: users_total (= users), new_week (= signups_7d), active_today (any activity since 00:00 UTC), active_week (last 7 days). */
  users_total: number;
  new_week: number;
  active_today: number;
  active_week: number;
  scans_today: number;
  chat_today: number;
  model_calls_24h: { ok: number; failed: number; p50_ms: number | null };
  text_model: string;
  vision_model: string;
  storage: { photos_mb: number; photos_count: number; users_with_photos: number; budget_mb: number };
};
export type AdminInvite = {
  id: string;
  code: string;
  owner_user_id: string | null;
  owner_username: string | null;
  uses: number;
  max_uses: number | null;
  expires_at: string | null;
  disabled: number;
  created_at: string;
};
export type AdminUser = {
  id: string;
  email: string;
  username: string | null;
  created_at: string;
  last_seen_at: string | null;
  /** 8.37: the latest of last seen, a task done, a workout, a scan, a focus session, a chat message. */
  last_active: string | null;
  is_admin: boolean;
  xp: number;
  rank_name: string;
  tasks_7d: number;
  workouts_7d: number;
  scans_7d: number;
  focus_7d: number;
};
