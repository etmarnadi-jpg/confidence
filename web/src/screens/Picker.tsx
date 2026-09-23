// 10.9 Exercise picker (a sheet, 6.20): a search input at the top, filter chips by
// muscle and by equipment, then a table Exercise | Muscle | Equipment. Tapping a
// row adds that exercise. The list (GET /api/exercises, once per app load) is
// filtered here with the API's own rule and drawn in chunks of 40 as you scroll.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Chips } from "../components/Chips";
import { Field, Input } from "../components/Field";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { Table } from "../components/Table";
import { filterExercises, loadExercises, words, type ExerciseList } from "../data/exercises";
import type { Exercise } from "../data/types";
import "./Picker.css";

export const CHUNK = 40;
const ALL = "All";

type Props = { onPick: (x: Exercise) => void; onClose: () => void; /** Keys already in the list (still pickable). */ label?: string };

export function Picker({ onPick, onClose }: Props) {
  const [list, setList] = useState<ExerciseList | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState<string>(ALL);
  const [equip, setEquip] = useState<string>(ALL);
  const [shown, setShown] = useState(CHUNK);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    loadExercises()
      .then((l) => live && setList(l))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  const muscleOpts = useMemo(() => (list ? [ALL, ...list.muscles.map(words)] : [ALL]), [list]);
  const equipOpts = useMemo(() => (list ? [ALL, ...list.equipment.map(words)] : [ALL]), [list]);
  const value = (label: string, all: string[] | undefined) => (label === ALL ? null : all?.find((m) => words(m) === label) ?? null);
  const rows = useMemo(() => (list ? filterExercises(list.items, q, value(muscle, list.muscles), value(equip, list.equipment)) : []), [list, q, muscle, equip]);
  // A new filter starts again from the first chunk.
  useEffect(() => setShown(CHUNK), [q, muscle, equip]);
  // The next chunk when the end of the list scrolls into view.
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === "undefined" || shown >= rows.length) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) setShown((n) => Math.min(rows.length, n + CHUNK));
    });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, shown, list]);
  return (
    <Sheet open onClose={onClose} label={list ? `${list.items.length} exercises` : "Exercises"} title="Add exercise">
      <Field label="Search" id="pk-q">
        <Input id="pk-q" value={q} onValue={setQ} type="search" autoComplete="off" enterKeyHint="search" />
      </Field>
      <div class="pk-f">
        <p class="mono">Muscle</p>
        <Chips filter label="Muscle" items={muscleOpts} selected={muscle} onPick={setMuscle} />
      </div>
      <div class="pk-f">
        <p class="mono">Equipment</p>
        <Chips filter label="Equipment" items={equipOpts} selected={equip} onPick={setEquip} />
      </div>
      <div class="pk-list">
        {failed ? (
          <p class="muted">That did not load. Your data is safe.</p>
        ) : !list ? (
          <div class="sk-set">
            <Sk h={40} />
            <Sk h={40} />
            <Sk h={40} />
          </div>
        ) : rows.length ? (
          <Table
            caption="Exercises"
            cols={[{ label: "Exercise", cls: "t" }, { label: "Muscle" }, { label: "Equipment", min: true }]}
            rows={rows.slice(0, shown).map((x) => ({
              key: x.key,
              onClick: () => onPick(x),
              label: `Add ${x.name}`,
              cells: [x.name, words(x.muscle_group), words(x.equipment)],
            }))}
          />
        ) : (
          <p class="muted">No exercise matches that.</p>
        )}
        <div ref={end} class="pk-end" aria-hidden="true" />
      </div>
    </Sheet>
  );
}
