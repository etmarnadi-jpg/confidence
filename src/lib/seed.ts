// The seed files, bundled into the Worker. The same files are loaded into D1
// (migrations/0004_seed.sql, built by ops/build-seed.ts) for export and joins;
// the Worker reads them from here so a request never spends D1 queries on them.
import tasksJson from "../seed/tasks.json";
import programsJson from "../seed/programs.json";
import questsJson from "../seed/quests.json";
import badgesJson from "../seed/badges.json";
import quizJson from "../seed/quiz.json";
import voicePromptsJson from "../seed/prompts.json";
import exercisesJson from "../seed/exercises.json";
import type { LibraryTask, Program } from "./plan-shape";

export interface QuestDef {
  key: string;
  title: string;
  description: string;
  target: number;
  metric: string;
  xp: number;
  goal: string;
}
export type BadgeRule =
  | { kind: "count"; event: string; n: number }
  | { kind: "streak"; n: number }
  | { kind: "scan_score"; scan: string; min: number }
  | { kind: "level"; n: number };
export interface BadgeDef {
  key: string;
  name: string;
  description: string;
  category: "fitness" | "social" | "appearance";
  rule: BadgeRule;
}
export interface QuizStep {
  step: number;
  key: string;
  type: "boolean" | "multi" | "single" | "scale" | "number" | "text" | "height_weight";
  question: string;
  required: boolean;
  options?: (string | number)[];
  min?: number;
  max?: number;
  max_length?: number;
}

export const LIBRARY = tasksJson as LibraryTask[];
export const LIBRARY_BY_KEY = new Map(LIBRARY.map((t) => [t.key, t]));
export const PROGRAMS = programsJson as Program[];
export const PROGRAM_BY_SLUG = new Map(PROGRAMS.map((p) => [p.slug, p]));
export const QUESTS = questsJson as QuestDef[];
export const QUEST_BY_KEY = new Map(QUESTS.map((q) => [q.key, q]));
export const BADGES = badgesJson as BadgeDef[];
export const QUIZ = (quizJson as { steps: QuizStep[] }).steps;

export interface VoicePrompt {
  key: string;
  text: string;
  seconds: 30 | 45 | 60;
  category: string;
}
export const VOICE_PROMPTS = voicePromptsJson as VoicePrompt[];

export interface ExerciseDef {
  key: string;
  name: string;
  muscle_group: string;
  secondary_muscles: string[];
  equipment: "barbell" | "dumbbell" | "machine" | "cable" | "bodyweight" | "kettlebell" | "band";
  kind: "reps" | "time" | "distance";
  bodyweight: 0 | 1;
}
export const EXERCISES = exercisesJson as ExerciseDef[];
export const EXERCISE_BY_KEY = new Map(EXERCISES.map((e) => [e.key, e]));
export const MUSCLE_GROUPS = [...new Set(EXERCISES.map((e) => e.muscle_group))].sort();
export const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band"] as const;
