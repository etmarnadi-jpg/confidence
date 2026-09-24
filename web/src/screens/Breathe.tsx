// 10.12 Breathing `/app/breathe` (a Today-area screen). Top: the pattern strip
// (BOX / 4-7-8 / COHERENCE) and the length strip (1 / 3 / 5 MIN), Primary "Begin".
// Then the breathing block (6.28) full width and a mono line "ROUND 3 OF 8". The
// phone vibrates on each phase change (navigator.vibrate, where it exists).
// Opened from a breathing task (`?task=<id>`, Today) the task's title is the label,
// the pattern and length follow the task, and the finished session is sent with
// `plan_task_id`: the server marks the task done and pays the task's own XP.
// POST /api/breathing/sessions is sent when the last round ends; "Stop" ends early
// and saves nothing.
import { play } from "../lib/sound";
import { useRef, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Breathing } from "../components/Breathing";
import { Button } from "../components/Button";
import { Note } from "../components/Note";
import { Sk } from "../components/StateTile";
import { Strip } from "../components/Strip";
import { loadBreatheTask, saveBreathing } from "../data/breathe";
import type { BreathPattern, Task } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { roundsFor, useBreathClock } from "../lib/breath";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { num } from "../text";
import "./Breathe.css";

const PATTERN_OPTS: Array<{ value: BreathPattern; label: string }> = [
  { value: "box", label: "Box" },
  { value: "478", label: "4-7-8" },
  { value: "coherence", label: "Coherence" },
];
const LENGTH_OPTS = [1, 3, 5].map((n) => ({ value: String(n), label: `${n} min` }));

/** The pattern a task's title asks for ("4-7-8 Breathing" → 478), else box. */
export function patternFor(task: Pick<Task, "title" | "one_line"> | null): BreathPattern {
  const t = `${task?.title ?? ""} ${task?.one_line ?? ""}`.toLowerCase();
  if (/4-7-8|478/.test(t)) return "478";
  if (/coherence|six breaths/.test(t)) return "coherence";
  return "box";
}

/** The strip length nearest the task's minutes (1, 3 or 5). */
export function lengthFor(minutes: number | undefined): number {
  if (!minutes) return 3;
  return [1, 3, 5].reduce((best, n) => (Math.abs(n - minutes) < Math.abs(best - minutes) ? n : best), 3);
}

const skeleton = (
  <div class="sk-set">
    <Sk w="100%" h={44} />
    <Sk w="100%" h={44} />
    <Sk w="140px" h={44} />
  </div>
);

export function Breathe({ search }: { search: string }) {
  useTitle("Breathing");
  const taskId = useRef(new URLSearchParams(search).get("task")).current;
  const { view, retry } = useData<{ task: Task | null }>("breathe", (signal) => loadBreatheTask(taskId, signal).then((task) => ({ task })), search);
  return (
    <AppShell area="/app">
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={{ task: null }}>
        {(d) => <BreatheView task={d.task} taskId={taskId && d.task ? taskId : null} />}
      </DataView>
    </AppShell>
  );
}

function BreatheView({ task, taskId }: { task: Task | null; taskId: string | null }) {
  const [pattern, setPattern] = useState<BreathPattern>(() => patternFor(task));
  const [minutes, setMinutes] = useState(() => lengthFor(task?.minutes));
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [taskDone, setTaskDone] = useState(task?.status === "done");
  const rounds = roundsFor(pattern, minutes);
  const save = async () => {
    setRunning(false);
    setBusy(true);
    try {
      const r = await saveBreathing(pattern, minutes, taskId && !taskDone ? taskId : null);
      if (r.task) setTaskDone(true);
      // The task-done tone for a ticked task, the level-up tone on a level-up (§1.10).
      if (r.level_up) play("level");
      else if (r.task) play("done");
      setNote(r.task ? `Done. ${r.task.title} is ticked. +${num(r.xp_awarded)} XP.` : `Done. +${num(r.xp_awarded)} XP.`);
    } catch (e) {
      const ui = failureOf(e);
      setNote(ui.kind === "note" || ui.kind === "fields" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
    } finally {
      setBusy(false);
    }
  };
  const b = useBreathClock(pattern, rounds, running, () => void save());
  // On Begin the block moves up under the header, so the block and the round line sit
  // above the phone's bottom bar (main's bottom padding leaves room for the scroll).
  const roundRef = useRef<HTMLElement>(null);
  const begin = () => {
    setNote("");
    setRunning(true);
    requestAnimationFrame(() => (roundRef.current?.previousElementSibling as HTMLElement | null)?.scrollIntoView({ block: "start" }));
  };
  const label = task ? `${task.title} · ${taskDone ? "Done" : `${task.xp} XP`}` : "Breathing";
  return (
    <>
      <section class="tile pd bt-top">
        <p class="mono">{label}</p>
        <h1 class="h2">Breathe</h1>
        <div class="bt-strips">
          <Strip label="Pattern" options={PATTERN_OPTS} value={pattern} onChange={(v) => !running && setPattern(v as BreathPattern)} />
          <Strip label="Length" options={LENGTH_OPTS} value={String(minutes)} onChange={(v) => !running && setMinutes(Number(v))} />
        </div>
        <div class="bt-act">
          {running ? (
            <Button kind="s" onClick={() => setRunning(false)}>
              Stop
            </Button>
          ) : (
            <Button
              kind="p"
              busy={busy ? "Saving" : null}
              onClick={begin}
            >
              Begin
            </Button>
          )}
          <Note text={note} />
        </div>
      </section>
      <Breathing phase={b.phase} phaseSeconds={b.phaseSeconds} count={b.count} idle={!running} />
      <section class="tile pd bt-round" ref={roundRef}>
        <p class="mono" aria-live="polite">
          Round {running ? b.round : 1} of {rounds}
        </p>
      </section>
    </>
  );
}
