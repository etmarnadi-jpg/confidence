// Saving a scan: the row, its photos (only when save: true, in D1 `photos`),
// scan XP (15, first 3 a day), the "scans" quest metric and badges.
import type { Env } from "../env";
import { nowIso, ulid } from "./ids";
import { advanceQuests, checkBadges } from "./progress";
import { mondayOf } from "./dates";
import { XP } from "./xp";
import type { ScanImage } from "./scan-images";
import { blobSql } from "./photos";

export type ScanKind = "physique" | "food" | "posture" | "outfit";
export const SCAN_KINDS: ScanKind[] = ["physique", "food", "posture", "outfit"];
/** §6.2: scan XP is paid for the first 3 scans of a (local) day only. */
export const SCAN_XP_PER_DAY = 3;

export interface StoreScan {
  kind: ScanKind;
  input_text: string | null;
  result: unknown;
  model: string;
  ms: number;
  save: boolean;
  images: ScanImage[];
  summary: string;
}

export async function storeScan(env: Env, userId: string, today: string, s: StoreScan) {
  const id = ulid();
  const now = nowIso();
  const photoIds = s.save ? s.images.map(() => ulid()) : [];
  const stmts: D1PreparedStatement[] = [];
  // The only place a scan photo is ever written, and only when asked.
  if (s.save) {
    s.images.forEach((img, i) => {
      const blob = blobSql(img.bytes);
      stmts.push(
        env.DB.prepare(`INSERT INTO photos (id, user_id, kind, mime, bytes, created_at, updated_at) VALUES (?, ?, 'scan', ?, ${blob.sql}, ?, ?)`).bind(
          photoIds[i],
          userId,
          img.mime,
          ...blob.args,
          now,
          now,
        ),
      );
    });
  }
  stmts.push(
    env.DB.prepare(
      `INSERT INTO scans (id, user_id, kind, input_text, result, model, ms, saved, photo_keys, summary, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    ).bind(id, userId, s.kind, s.input_text, JSON.stringify(s.result), s.model, s.ms, s.save ? 1 : 0, s.save ? JSON.stringify(photoIds) : null, s.summary, now, now),
  );
  // XP 15 for the first 3 scans of the day: one statement, ref = "<date>#<scan id>".
  stmts.push(
    env.DB.prepare(
      `INSERT INTO xp_events (id, user_id, amount, kind, ref_id, created_at, updated_at)
       SELECT ?1, ?2, ?3, 'scan', ?4, ?5, ?5
        WHERE (SELECT COUNT(*) FROM xp_events WHERE user_id = ?2 AND kind = 'scan' AND ref_id LIKE ?6) < ?7
       ON CONFLICT(user_id, kind, ref_id) DO NOTHING`,
    ).bind(ulid(), userId, XP.scan, `${today}#${id}`, now, `${today}#%`, SCAN_XP_PER_DAY),
  );
  const out = await env.DB.batch(stmts);
  const xp = (out[out.length - 1]?.meta.changes ?? 0) > 0 ? XP.scan : 0;
  const quests = await advanceQuests(env, userId, mondayOf(today), ["scans"]);
  const badges = await checkBadges(env, userId);
  return { scan_id: id, photo_ids: photoIds, xp_awarded: xp, quests_advanced: quests, badges_earned: badges };
}

export interface ScanRow {
  id: string;
  kind: ScanKind;
  input_text: string | null;
  result: string;
  model: string | null;
  ms: number | null;
  saved: number;
  photo_keys: string | null;
  summary: string | null;
  created_at: string;
}

export function scanOut(r: ScanRow) {
  let photos: string[] = [];
  try {
    const p = JSON.parse(r.photo_keys ?? "[]");
    if (Array.isArray(p)) photos = p.filter((x): x is string => typeof x === "string");
  } catch {
    photos = [];
  }
  let result: unknown = null;
  try {
    result = JSON.parse(r.result);
  } catch {
    result = null;
  }
  return {
    id: r.id,
    kind: r.kind,
    created_at: r.created_at,
    saved: r.saved === 1,
    input_text: r.input_text,
    summary: r.summary,
    model: r.model,
    ms: r.ms,
    result,
    photos: photos.map((p) => ({ id: p, url: `/api/coach/scans/${r.id}/photos/${p}` })),
  };
}

export const SCAN_COLS = "id, kind, input_text, result, model, ms, saved, photo_keys, summary, created_at";
