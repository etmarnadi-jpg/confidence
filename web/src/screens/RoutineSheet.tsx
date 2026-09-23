// The routine sheet on Train (10.7; POST /api/routines, PATCH and DELETE
// /api/routines/:id): a name, the exercises as a table Exercise | Sets | Reps with
// the numbers typed in the cells (time and distance exercises log seconds in the
// live workout, so they have no reps here), Quiet "Add exercise" (the picker,
// 10.9, in the same sheet), Quiet "Remove" per row, Secondary "Delete" for a saved
// routine (confirm), Primary "Save routine".
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, Input } from "../components/Field";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { Table } from "../components/Table";
import { loadExercises } from "../data/exercises";
import { deleteRoutine, saveRoutine } from "../data/train";
import type { Exercise, ExerciseKind, Routine } from "../data/types";
import { Picker } from "./Picker";
import "./Cells.css";
import "./Train.css";

type Row = { key: string; name: string; kind: ExerciseKind; sets: string; reps: string; weight: number | null; rest: number };

type Props = { routine: Routine | null; onClose: () => void; onSaved: (r: Routine | null) => void };

const int = (s: string, lo: number, hi: number) => {
  const n = Math.round(Number(s));
  return Number.isFinite(n) && s.trim() !== "" ? Math.min(hi, Math.max(lo, n)) : null;
};

export function RoutineSheet({ routine, onClose, onSaved }: Props) {
  const [name, setName] = useState(routine?.name ?? "");
  const [rows, setRows] = useState<Row[]>(
    () => routine?.exercises.map((x) => ({ key: x.exercise_key, name: x.name, kind: "reps" as ExerciseKind, sets: String(x.target_sets), reps: String(x.target_reps), weight: x.target_weight_kg, rest: x.rest_seconds })) ?? [],
  );
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [nameErr, setNameErr] = useState<string | null>(null);
  // Each exercise's kind comes from the exercise list (§8.18).
  useEffect(() => {
    let live = true;
    loadExercises()
      .then((l) => {
        if (!live) return;
        const kinds = new Map(l.items.map((x) => [x.key, x.kind]));
        setRows((rs) => rs.map((r) => ({ ...r, kind: kinds.get(r.key) ?? r.kind })));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = (x: Exercise) => {
    setRows((rs) => [...rs, { key: x.key, name: x.name, kind: x.kind, sets: "3", reps: x.kind === "reps" ? "10" : "1", weight: null, rest: 90 }]);
    setPicking(false);
  };

  const save = async () => {
    setNote("");
    setNameErr(null);
    const exercises = rows.map((r) => ({
      exercise_key: r.key,
      target_sets: int(r.sets, 1, 20) ?? 3,
      target_reps: r.kind === "reps" ? int(r.reps, 1, 100) ?? 10 : 1,
      target_weight_kg: r.weight,
      rest_seconds: r.rest,
    }));
    setBusy("Saving");
    try {
      const saved = await saveRoutine({ name: name.trim(), exercises }, routine?.id ?? null);
      onSaved(saved);
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") {
        if (ui.fields.name) setNameErr(ui.fields.name);
        else setNote(ui.text);
      } else if (ui.kind === "note") setNote(ui.text);
      else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
      else setNote("That did not load. Your data is safe.");
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!routine) return;
    setBusy("Deleting");
    try {
      await deleteRoutine(routine.id);
      onSaved(null);
    } catch (e) {
      const ui = failureOf(e);
      setConfirm(false);
      setNote(ui.kind === "note" ? ui.text : "That did not load. Your data is safe.");
      setBusy(null);
    }
  };

  if (picking) return <Picker onPick={add} onClose={() => setPicking(false)} />;
  if (confirm)
    return <ConfirmDialog open title="Delete this routine" sentence="Workouts you logged with it stay." onCancel={() => setConfirm(false)} onConfirm={remove} busy={busy === "Deleting" ? busy : null} />;

  const ok = name.trim().length > 0 && rows.length > 0;
  return (
    <Sheet
      open
      onClose={onClose}
      label={routine ? "Routine" : "New routine"}
      title={routine ? routine.name : "New routine"}
      actions={
        <>
          {routine && (
            <Button kind="s" disabled={!!busy} onClick={() => setConfirm(true)}>
              Delete
            </Button>
          )}
          <Button kind="p" disabled={!ok} busy={busy === "Saving" ? busy : null} onClick={save}>
            Save routine
          </Button>
        </>
      }
    >
      <Field label="Name" id="rt-name" error={nameErr}>
        <Input id="rt-name" value={name} onValue={setName} maxLength={80} autoComplete="off" invalid={!!nameErr} />
      </Field>
      {rows.length > 0 && (
        <div class="rt-list">
          <Table
            caption="Exercises in this routine"
            cols={[{ label: "Exercise", cls: "t" }, { label: "Sets" }, { label: "Reps" }, { label: "Remove", hide: true }]}
            rows={rows.map((r, i) => ({
              key: `${r.key}-${i}`,
              cells: [
                r.name,
                <input class="in cell-in" aria-label={`${r.name}: sets`} inputMode="numeric" value={r.sets} onInput={(e) => set(i, { sets: (e.currentTarget as HTMLInputElement).value })} />,
                r.kind === "reps" ? (
                  <input class="in cell-in" aria-label={`${r.name}: reps`} inputMode="numeric" value={r.reps} onInput={(e) => set(i, { reps: (e.currentTarget as HTMLInputElement).value })} />
                ) : (
                  { v: "—", cls: "n" }
                ),
                <Button kind="q" class="cell-q" aria-label={`Remove ${r.name}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                  Remove
                </Button>,
              ],
            }))}
          />
        </div>
      )}
      <div>
        <Button kind="q" class="rt-add" onClick={() => setPicking(true)}>
          Add exercise
        </Button>
        <Note text={note} />
      </div>
    </Sheet>
  );
}
