// 10.8 Live workout `/app/train/live` (§8.18, units §1.15). No bottom bar during a
// live session; header right: Secondary "Finish".
// - Opened as `?routine=<id>` (that routine), `?next=1` (the next routine), or with
//   nothing (an empty session). Once started the address becomes `?workout=<id>` so
//   a reload carries on with the same workout (the API keeps one open at a time).
// - Top tile: mono "PUSH DAY · 00:34:12"; the rest timer (6.27) while resting,
//   otherwise the next set in H2 ("Bench press · set 3 of 4").
// - One tile per exercise: the name in Rank style, the previous best from
//   stats.bests in mono muted ("Best 70 kg × 8", "Best 20 reps" or "—"), a set
//   table by the exercise's `kind` (§8.18): reps → Set | KG | Reps | Done (no
//   weight column for a bodyweight exercise); time and distance → Set | Sec |
//   Done, sent as { reps: 0, seconds }. Ticking Done saves the set and starts the
//   rest; unticking deletes it; editing a done set saves it again. Quiet "Add set".
// - Action row (pinned at the bottom on phones): Secondary "Add exercise" (the
//   picker, 10.9), Primary "Finish workout" (the finish sheet: Time, Volume, Sets,
//   XP "+40", or "0" with the reason in the note line when 8.33 would pay nothing,
//   Secondary "Delete workout", Primary "Save workout").
import { play } from "../lib/sound";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { Box } from "../components/Checkbox";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { Table, type Col } from "../components/Table";
import { mmss, Timer } from "../components/Timer";
import { passTrainNote } from "../data/train";
import { DEFAULT_REST, DEFAULT_SEC, bestLine, buildTiles, finishXp, setBody, type ExTile, type Row } from "../lib/sets";
import type { Best, Exercise } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { deleteSet, deleteWorkout, finishWorkout, saveSet, startWorkout, type LiveWorkout, type Started } from "../data/workout";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { num } from "../text";
import { formatVolume, unitLabel, type Units } from "../units";
import { Picker } from "./Picker";
import { hoursMinutes } from "./Today";
import "../components/KeyValues.css";
import "./Cells.css";
import "./Workout.css";

/** "00:34:12". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${mmss(s % 3600)}`;
}

function readHow(search: string) {
  const p = new URLSearchParams(search);
  return { workout: p.get("workout"), routine: p.get("routine"), next: p.get("next") === "1" };
}

const skeleton = (
  <div class="sk-set">
    <Sk w="200px" h={12} />
    <Sk w="60%" h={44} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Workout({ search }: { search: string }) {
  useTitle("Workout");
  // Keyed on the address: "Open it" (a blocked start) opens the other workout here.
  const how = useMemo(() => readHow(search), [search]);
  const { view, retry } = useData<Started>(`workout${search}`, (signal) => startWorkout(how, signal), search);
  const [finishing, setFinishing] = useState(false);
  const live = view.status === "ready" && "workout" in view.data ? view.data : null;
  const over = view.status === "ready" && "over" in view.data;
  // BH-03: a finished (or deleted) workout reached from history goes to Train, in place.
  useEffect(() => {
    if (over) navigate("/app/train", { replace: true });
  }, [over]);
  // The address carries the workout id from now on (a reload resumes it).
  useEffect(() => {
    if (!live) return;
    const want = `?workout=${encodeURIComponent(live.workout.id)}`;
    if (location.search !== want && !new URLSearchParams(location.search).get("state")) {
      const mock = new URLSearchParams(location.search).get("mock");
      history.replaceState(null, "", `/app/train/live${want}${mock ? `&mock=${mock}` : ""}`);
    }
  }, [live?.workout.id]);
  return (
    <AppShell
      area="/app/train"
      bar={false}
      action={
        live ? (
          <Button kind="s" onClick={() => setFinishing(true)}>
            Finish
          </Button>
        ) : null
      }
    >
      <DataView view={view} retry={retry} skeleton={skeleton}>
        {(d) =>
          "workout" in d ? (
            <WorkoutView d={d} finishing={finishing} setFinishing={setFinishing} />
          ) : "blocked" in d ? (
            <div class="row">
              <div class="tile wo-top">
                <Note text="Finish or delete the open workout first." />
                <Button kind="s" onClick={() => navigate(`/app/train/live?workout=${encodeURIComponent(d.blocked)}`, { replace: true })}>
                  Open it
                </Button>
              </div>
            </div>
          ) : (
            skeleton
          )
        }
      </DataView>
    </AppShell>
  );
}

function WorkoutView({ d, finishing, setFinishing }: { d: LiveWorkout; finishing: boolean; setFinishing: (v: boolean) => void }) {
  const u = d.units;
  const [tiles, setTiles] = useState<ExTile[]>(() => buildTiles(d));
  const [now, setNow] = useState(Date.now());
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const current = useRef(tiles);
  current.current = tiles;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (rest && now >= rest.until) setRest(null);
  }, [now, rest]);

  const bests = useMemo(() => new Map(d.bests.map((b) => [b.exercise_key, b])), [d.bests]);
  const elapsed = (now - Date.parse(d.workout.started_at)) / 1000;
  const title = d.routine?.name ?? "Workout";

  const patchRow = (ti: number, n: number, p: Partial<Row>) =>
    setTiles((ts) => ts.map((t, i) => (i === ti ? { ...t, rows: t.rows.map((r) => (r.n === n ? { ...r, ...p } : r)) } : t)));

  const fail = (e: unknown) => {
    const ui = failureOf(e);
    if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
    else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
    else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
  };

  const save = async (ti: number, r: Row, startRest: boolean) => {
    const t = current.current[ti]!;
    const body = setBody(t, r, u);
    if (!body) return;
    setNote("");
    patchRow(ti, r.n, { busy: true, done: true });
    try {
      const s = await saveSet(d.workout.id, body);
      patchRow(ti, r.n, { busy: false, done: true, id: s.id });
      if (startRest) setRest({ until: Date.now() + t.rest * 1000, total: t.rest });
    } catch (e) {
      patchRow(ti, r.n, { busy: false, done: r.done });
      fail(e);
    }
  };

  const toggle = async (ti: number, r: Row) => {
    if (r.busy) return;
    if (!r.done) return save(ti, r, true);
    if (!r.id) return;
    setNote("");
    patchRow(ti, r.n, { busy: true, done: false });
    try {
      await deleteSet(d.workout.id, r.id);
      patchRow(ti, r.n, { busy: false, done: false, id: null });
    } catch (e) {
      patchRow(ti, r.n, { busy: false, done: true });
      fail(e);
    }
  };

  const edit = (ti: number, n: number, field: "w" | "reps" | "sec", v: string) => patchRow(ti, n, { [field]: v } as Partial<Row>);
  /** After an edit of a done set, save it again (the API upserts on exercise + set number). */
  const commit = (ti: number, n: number) => {
    const r = current.current[ti]?.rows.find((x) => x.n === n);
    if (r && r.done && !r.busy) void save(ti, r, false);
  };

  const addSet = (ti: number) =>
    setTiles((ts) =>
      ts.map((t, i) => {
        if (i !== ti) return t;
        const last = t.rows[t.rows.length - 1];
        return { ...t, rows: [...t.rows, { n: (last?.n ?? 0) + 1, w: last?.w ?? "", reps: last?.reps ?? "10", sec: last?.sec ?? DEFAULT_SEC, done: false, id: null, busy: false }] };
      }),
    );

  const addExercise = (x: Exercise) => {
    setPicking(false);
    setTiles((ts) => {
      const at = ts.findIndex((t) => t.key === x.key);
      if (at >= 0) return ts;
      return [...ts, { key: x.key, name: x.name, kind: x.kind, bodyweight: x.bodyweight, rest: DEFAULT_REST, rows: [{ n: 1, w: "", reps: "10", sec: DEFAULT_SEC, done: false, id: null, busy: false }] }];
    });
  };

  // The next set: the first one not done yet.
  let next: { t: ExTile; r: Row } | null = null;
  for (const t of tiles) {
    const r = t.rows.find((x) => !x.done);
    if (r) {
      next = { t, r };
      break;
    }
  }
  const resting = rest && now < rest.until ? rest : null;

  return (
    <>
      <section class="tile pd wo-top" aria-live="polite">
        <p class="mono">
          {title} · <span class="wo-clock">{clock(elapsed)}</span>
        </p>
        {resting ? (
          <div class="wo-rest">
            <Timer label="Rest" seconds={Math.ceil((resting.until - now) / 1000)} progress={Math.min(100, (1 - (resting.until - now) / (resting.total * 1000)) * 100)} />
            <div class="wo-skip">
              <Button kind="q" onClick={() => setRest(null)}>
                Skip rest
              </Button>
            </div>
          </div>
        ) : (
          <h1 class="h2 wo-next">{next ? `${next.t.name} · set ${next.r.n} of ${next.t.rows.length}` : tiles.length ? "All sets done" : "Add an exercise"}</h1>
        )}
        <Note text={note} />
      </section>

      {tiles.map((t, ti) => (
        <ExerciseTile key={t.key} t={t} u={u} best={bests.get(t.key)} onToggle={(r) => void toggle(ti, r)} onEdit={(n, f, v) => edit(ti, n, f, v)} onCommit={(n) => commit(ti, n)} onAddSet={() => addSet(ti)} />
      ))}

      <div class="wo-act">
        <Button kind="s" onClick={() => setPicking(true)}>
          Add exercise
        </Button>
        <Button kind="p" onClick={() => setFinishing(true)}>
          Finish workout
        </Button>
      </div>

      {picking && <Picker onPick={addExercise} onClose={() => setPicking(false)} />}
      {finishing && <FinishSheet d={d} tiles={tiles} elapsed={elapsed} onClose={() => setFinishing(false)} />}
    </>
  );
}

type TileProps = {
  t: ExTile;
  u: Units;
  best: Best | undefined;
  onToggle: (r: Row) => void;
  onEdit: (n: number, field: "w" | "reps" | "sec", v: string) => void;
  onCommit: (n: number) => void;
  onAddSet: () => void;
};

function ExerciseTile({ t, u, best, onToggle, onEdit, onCommit, onAddSet }: TileProps) {
  const weighted = t.kind === "reps" && !t.bodyweight;
  const cols: Col[] = [{ label: "Set", cls: "n" }];
  // The last number column takes the spare width, so the inputs sit together on the left.
  if (t.kind !== "reps") cols.push({ label: "Sec", cls: "t" });
  else {
    if (weighted) cols.push({ label: unitLabel(u) });
    cols.push({ label: "Reps", cls: "t" });
  }
  cols.push({ label: "Done" });
  const input = (r: Row, field: "w" | "reps" | "sec", label: string) => (
    <input
      class="in cell-in"
      aria-label={`${t.name}, set ${r.n}: ${label}`}
      inputMode={field === "w" ? "decimal" : "numeric"}
      value={r[field]}
      onInput={(e) => onEdit(r.n, field, (e.currentTarget as HTMLInputElement).value)}
      onChange={() => onCommit(r.n)}
    />
  );
  return (
    <section class="tile tw wo-ex" aria-label={t.name}>
      <div class="wo-ex-head">
        <h2 class="rank">{t.name}</h2>
        <p class="mono">{bestLine(best, u)}</p>
      </div>
      <Table
        class="wo-sets"
        caption={`${t.name} sets`}
        cols={cols}
        rows={t.rows.map((r) => {
          const ok = setBody(t, r, u) !== null;
          const cells = [String(r.n)];
          const out: Array<unknown> = [...cells];
          if (t.kind !== "reps") out.push(input(r, "sec", "seconds"));
          else {
            if (weighted) out.push(input(r, "w", unitLabel(u).toLowerCase()));
            out.push(input(r, "reps", "reps"));
          }
          out.push(
            <button
              type="button"
              class="wo-done"
              role="checkbox"
              aria-checked={r.done}
              aria-label={`${t.name}, set ${r.n} done`}
              disabled={r.busy || (!r.done && !ok)}
              onClick={() => onToggle(r)}
            >
              <Box on={r.done} />
            </button>,
          );
          return { key: String(r.n), cls: r.done ? "done" : undefined, cells: out as never[] };
        })}
      />
      <div class="wo-add">
        <Button kind="q" onClick={onAddSet}>
          Add set
        </Button>
      </div>
    </section>
  );
}

function FinishSheet({ d, tiles, elapsed, onClose }: { d: LiveWorkout; tiles: ExTile[]; elapsed: number; onClose: () => void }) {
  const u = d.units;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  let sets = 0;
  let volume = 0;
  for (const t of tiles)
    for (const r of t.rows) {
      if (!r.done) continue;
      sets++;
      const b = setBody(t, r, u);
      if (b && b.weight_kg) volume += b.reps * b.weight_kg;
    }
  // 8.33: "+40" only when the workout qualifies as far as this screen can tell.
  const xp = finishXp(sets, elapsed);
  const save = async () => {
    setBusy("Saving");
    setNote("");
    try {
      const r = await finishWorkout(d.workout.id);
      if (r.level_up) play("level");
      passTrainNote(`Workout saved. +${num(r.xp_awarded)} XP.`);
      navigate("/app/train");
    } catch (e) {
      const ui = failureOf(e);
      setNote(ui.kind === "note" || ui.kind === "fields" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
      setBusy(null);
    }
  };
  const remove = async () => {
    setBusy("Deleting");
    try {
      await deleteWorkout(d.workout.id);
      passTrainNote("Workout deleted.");
      navigate("/app/train");
    } catch (e) {
      setConfirm(false);
      const ui = failureOf(e);
      setNote(ui.kind === "note" ? ui.text : "That did not load. Your data is safe.");
      setBusy(null);
    }
  };
  if (confirm) return <ConfirmDialog open title="Delete this workout" sentence="The sets you logged in it are removed." onCancel={() => setConfirm(false)} onConfirm={remove} busy={busy === "Deleting" ? busy : null} />;
  return (
    <Sheet
      open
      onClose={onClose}
      label={d.routine?.name ?? "Workout"}
      title="Finish workout"
      actions={
        <>
          <Button kind="s" disabled={!!busy} onClick={() => setConfirm(true)}>
            Delete workout
          </Button>
          <Button kind="p" busy={busy === "Saving" ? busy : null} onClick={save}>
            Save workout
          </Button>
        </>
      }
    >
      <KeyValues
        items={[
          { label: "Time", value: hoursMinutes(elapsed / 60) },
          { label: "Volume", value: `${formatVolume(volume, u)} ${unitLabel(u).toLowerCase()}` },
          { label: "Sets", value: String(sets) },
          { label: "XP", value: xp.value },
        ]}
      />
      <Note text={note || xp.note} />
    </Sheet>
  );
}
