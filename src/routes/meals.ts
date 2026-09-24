// §4.11 meals: log a food scan (or a manual entry) and read a day's totals.
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { gate } from "../lib/gate";
import { fail } from "../lib/errors";
import { isDate } from "../lib/dates";
import { nowIso, ulid } from "../lib/ids";
import { body, q, query } from "../lib/validate";
import { todayFor, userCtx } from "../lib/plans";
import { round1 } from "../prompts/common";
import type { FoodResult } from "../prompts/food";

export const meals = new Hono<AppEnv>();
gate(meals, "/api/meals");

const dateStr = z.string().refine(isDate, "Use a date like 2026-09-21.");
const macros = {
  calories: z.number().int().min(0).max(10000),
  protein_g: z.number().min(0).max(1000),
  carbs_g: z.number().min(0).max(1000),
  fat_g: z.number().min(0).max(1000),
};
const fromScan = z.object({ scan_id: z.string().min(1).max(40), name: z.string().trim().min(1).max(120).optional(), date: dateStr.optional() }).strict();
const manual = z.object({ name: z.string().trim().min(1).max(120), ...macros, date: dateStr.optional() }).strict();

interface MealRow {
  id: string;
  date: string;
  scan_id: string | null;
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  items: string | null;
  logged_at: string;
}
const mealOut = (m: MealRow) => ({ ...m, items: m.items ? JSON.parse(m.items) : null });

// POST /api/meals { scan_id, name?, date? } | { name, calories, protein_g, carbs_g, fat_g, date? }
meals.post("/api/meals", async (c) => {
  const input = await body(c, z.union([fromScan, manual]));
  const userId = c.get("userId");
  const u = await userCtx(c.env, userId);
  const date = input.date ?? todayFor(u);
  // BH-29: like body weight, a meal cannot be logged for a day that has not come yet.
  if (date > todayFor(u)) return fail(c, "validation_failed", "That day has not come yet.", { fields: ["date"] });
  let row: Omit<MealRow, "id" | "logged_at">;
  if ("scan_id" in input) {
    const s = await c.env.DB.prepare("SELECT kind, result FROM scans WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
      .bind(input.scan_id, userId)
      .first<{ kind: string; result: string }>();
    if (!s) return fail(c, "not_found", "No such scan.");
    if (s.kind !== "food") return fail(c, "validation_failed", "Only a food scan can be logged as a meal.");
    const r = JSON.parse(s.result) as FoodResult;
    const name = input.name ?? r.items.map((i) => i.name).join(", ").slice(0, 120);
    row = { date, scan_id: input.scan_id, name, calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g, items: JSON.stringify(r.items) };
  } else {
    row = { date, scan_id: null, name: input.name, calories: input.calories, protein_g: round1(input.protein_g), carbs_g: round1(input.carbs_g), fat_g: round1(input.fat_g), items: null };
  }
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO meals (id, user_id, date, scan_id, name, calories, protein_g, carbs_g, fat_g, items, logged_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, userId, row.date, row.scan_id, row.name, row.calories, row.protein_g, row.carbs_g, row.fat_g, row.items, now, now, now)
    .run();
  return c.json({ meal: mealOut({ id, logged_at: now, ...row }) }, 201);
});

// GET /api/meals?date= → { date, items, totals }
meals.get("/api/meals", async (c) => {
  const u = await userCtx(c.env, c.get("userId"));
  const date = query(c, z.object({ date: q.date() })).date ?? todayFor(u);
  const r = await c.env.DB.prepare(
    "SELECT id, date, scan_id, name, calories, protein_g, carbs_g, fat_g, items, logged_at FROM meals WHERE user_id = ? AND date = ? ORDER BY logged_at",
  )
    .bind(u.id, date)
    .all<MealRow>();
  const totals = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const m of r.results) {
    totals.calories += m.calories;
    totals.protein_g += m.protein_g;
    totals.carbs_g += m.carbs_g;
    totals.fat_g += m.fat_g;
  }
  return c.json({
    date,
    items: r.results.map(mealOut),
    totals: { calories: totals.calories, protein_g: round1(totals.protein_g), carbs_g: round1(totals.carbs_g), fat_g: round1(totals.fat_g) },
  });
});

meals.delete("/api/meals/:id", async (c) => {
  const r = await c.env.DB.prepare("DELETE FROM meals WHERE id = ? AND user_id = ?").bind(c.req.param("id"), c.get("userId")).run();
  if ((r.meta.changes ?? 0) === 0) return fail(c, "not_found", "No such meal.");
  return c.json({ deleted: true });
});
