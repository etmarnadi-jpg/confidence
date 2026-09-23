// 10.5 Task sheet with FULL-BUILD-SPEC §8.2 and §8.24. One sheet (6.20), four modes:
// - view: label "AFTERNOON · 5 MIN · 15 XP", the title in H2, "Why it matters" with
//   the task's `why`, and for journal tasks a textarea. Pinned actions: Quiet "Edit",
//   Quiet "Skip today", Primary "Mark done". (No "How" steps: the backend has none.)
// - edit: title, slot (3 choice tiles), XP 10-50 in steps of 5, minutes, and two
//   Quiet buttons "Move up" / "Move down" (disabled at the ends of the slot) that send
//   PUT /api/tasks/reorder. Secondary "Delete", Primary "Save" (PATCH /api/tasks/:id).
// - new ("Add a task"): the edit fields plus the repeat choice: Every day → daily,
//   Weekdays → weekdays, Once → none (POST /api/tasks). Recurrence is set only here.
// - delete: one sentence; a recurring task asks "This one" or "Every time"
//   (DELETE /api/tasks/:id?scope=one|series).
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { Field, Input, Textarea } from "../components/Field";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { Scale } from "../components/Scale";
import { Sheet } from "../components/Sheet";
import { createTask, deleteTask, loadJournal, patchTask, reorderSlot, type TaskFields } from "../data/today";
import type { Recurrence, Slot, Task } from "../data/types";
import { clean } from "../text";
import "./TaskSheet.css";

export type SheetMode = "view" | "edit" | "new" | "delete";

const SLOT_NAME: Record<Slot, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
const SLOT_OPTS = (["morning", "afternoon", "evening"] as Slot[]).map((s) => ({ value: s, label: SLOT_NAME[s] }));
const REPEAT_OPTS: Array<{ value: Recurrence; label: string }> = [
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Weekdays" },
  { value: "none", label: "Once" },
];

type Props = {
  mode: SheetMode;
  /** The task (view, edit, delete); null for a new one. */
  task: Task | null;
  /** Today's date (new tasks are dated today). */
  date: string;
  /** The tasks of the task's slot, in order (for Move up / Move down). */
  siblings: Task[];
  onMode: (m: SheetMode) => void;
  onClose: () => void;
  /** Mark done / Skip today: the Today screen does these (they move XP and the strip). */
  onDone: (t: Task, journal: string) => Promise<boolean>;
  onSkip: (t: Task) => Promise<boolean>;
  /** After an edit, a new task, a move or a delete: reload Today quietly. */
  onChanged: () => Promise<void>;
};

function showError(e: unknown, setNote: (s: string) => void, setErrs: (f: Record<string, string>) => void) {
  const ui = failureOf(e);
  if (ui.kind === "fields") setErrs(ui.fields);
  else if (ui.kind === "note") setNote(ui.text);
  else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
  else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
}

export function TaskSheet(p: Props) {
  const { mode, task } = p;
  const open = mode === "new" || !!task;
  if (!open) return null;
  if (mode === "delete" && task) return <DeleteSheet {...p} task={task} />;
  if ((mode === "edit" || mode === "new") && (task || mode === "new")) return <EditSheet {...p} />;
  if (task) return <ViewSheet {...p} task={task} />;
  return null;
}

function label(t: Task): string {
  return `${SLOT_NAME[t.slot] ?? t.slot} · ${t.minutes} min · ${t.xp} XP`;
}

function ViewSheet({ task, onMode, onClose, onDone, onSkip }: Props & { task: Task }) {
  const journal = task.kind === "journal";
  const [text, setText] = useState(task.journal ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!journal) return;
    let live = true;
    loadJournal(task)
      .then((t) => {
        if (live && t) setText((cur) => cur || t);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [task.id]);
  const done = task.status === "done";
  const act = async (kind: "done" | "skip") => {
    setBusy(kind === "done" ? "Saving" : "Skipping");
    setNote("");
    const ok = kind === "done" ? await onDone(task, text) : await onSkip(task);
    if (ok) onClose();
    else setBusy(null);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={label(task)}
      title={task.title}
      actions={
        <>
          <Button kind="q" onClick={() => onMode("edit")}>
            Edit
          </Button>
          <span class="dlg-sp" />
          {task.status === "todo" && (
            <Button kind="q" disabled={!!busy} busy={busy === "Skipping" ? busy : null} onClick={() => act("skip")}>
              Skip today
            </Button>
          )}
          {!done && (
            <Button kind="p" busy={busy === "Saving" ? busy : null} disabled={!!busy} onClick={() => act("done")}>
              Mark done
            </Button>
          )}
        </>
      }
    >
      {task.why ? (
        <div class="ts-why">
          <Mono>Why it matters</Mono>
          <p class="muted">{clean(task.why)}</p>
        </div>
      ) : task.one_line ? (
        <p class="muted">{clean(task.one_line)}</p>
      ) : null}
      {journal && (
        <Field label="Journal" id="ts-journal" help={task.one_line ? clean(task.one_line) : undefined}>
          <Textarea id="ts-journal" value={text} onValue={setText} maxLength={5000} disabled={done} />
        </Field>
      )}
      <Note text={note} />
    </Sheet>
  );
}

function EditSheet({ mode, task, date, siblings, onMode, onClose, onChanged }: Props) {
  const isNew = mode === "new" || !task;
  const [title, setTitle] = useState(task?.title ?? "");
  const [slot, setSlot] = useState<Slot>(task?.slot ?? "morning");
  const [xp, setXp] = useState<number>(task ? Math.min(50, Math.max(10, Math.round(task.xp / 5) * 5)) : 15);
  const [minutes, setMinutes] = useState(String(task?.minutes ?? 5));
  const [repeat, setRepeat] = useState<Recurrence>("none");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const mins = Number(minutes);
  const valid = !!title.trim() && Number.isInteger(mins) && mins >= 1 && mins <= 240;

  const save = async () => {
    if (!valid) return;
    setBusy("Saving");
    setNote("");
    setErrs({});
    try {
      if (isNew) {
        await createTask(date, { title, slot, xp, minutes: mins }, repeat);
      } else {
        const changes: Partial<TaskFields> = {};
        if (title.trim() !== task!.title) changes.title = title.trim();
        if (slot !== task!.slot) changes.slot = slot;
        if (xp !== task!.xp) changes.xp = xp;
        if (mins !== task!.minutes) changes.minutes = mins;
        if (Object.keys(changes).length) await patchTask(task!, changes);
      }
      await onChanged();
      if (isNew) onClose();
      else onMode("view");
    } catch (e) {
      showError(e, setNote, setErrs);
    } finally {
      setBusy(null);
    }
  };

  const idx = task ? siblings.findIndex((s) => s.id === task.id) : -1;
  const move = async (dir: -1 | 1) => {
    if (!task || idx < 0) return;
    const ids = siblings.map((s) => s.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    setBusy(dir < 0 ? "Moving up" : "Moving down");
    setNote("");
    try {
      await reorderSlot(task.date, task.slot, ids);
      await onChanged();
    } catch (e) {
      showError(e, setNote, setErrs);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      label={task ? label(task) : undefined}
      title={isNew ? "Add a task" : task!.title}
      actions={
        <>
          {isNew ? (
            <Button kind="q" onClick={onClose}>
              Cancel
            </Button>
          ) : (
            <>
              <Button kind="s" disabled={!!busy} onClick={() => onMode("delete")}>
                Delete
              </Button>
              <Button kind="q" disabled={!!busy} onClick={() => onMode("view")}>
                Cancel
              </Button>
            </>
          )}
          <span class="dlg-sp" />
          <Button kind="p" disabled={!valid || !!busy} busy={busy === "Saving" ? busy : null} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        class="ts-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Title" id="ts-title" error={errs.title}>
          <Input id="ts-title" value={title} onValue={setTitle} maxLength={80} invalid={!!errs.title} />
        </Field>
        <div class="fl">
          <Mono as="span">Slot</Mono>
          <ChoiceTiles label="Slot" cols={3} options={SLOT_OPTS} value={slot} onChange={(v) => setSlot(v as Slot)} />
        </div>
        <div class="fl">
          <Mono as="span">XP</Mono>
          <Scale label="XP" min={10} max={50} step={5} value={xp} onChange={setXp} />
        </div>
        <Field label="Minutes" id="ts-min" error={errs.minutes}>
          <Input id="ts-min" type="number" inputMode="numeric" min={1} max={240} value={minutes} onValue={setMinutes} invalid={!!errs.minutes} />
        </Field>
        {isNew && (
          <div class="fl">
            <Mono as="span">Repeat</Mono>
            <ChoiceTiles label="Repeat" cols={3} options={REPEAT_OPTS} value={repeat} onChange={(v) => setRepeat(v as Recurrence)} />
          </div>
        )}
        {!isNew && (
          <div class="ts-move">
            <Button kind="q" disabled={!!busy || idx <= 0} busy={busy === "Moving up" ? busy : null} onClick={() => move(-1)}>
              Move up
            </Button>
            <Button kind="q" disabled={!!busy || idx < 0 || idx >= siblings.length - 1} busy={busy === "Moving down" ? busy : null} onClick={() => move(1)}>
              Move down
            </Button>
          </div>
        )}
      </form>
      <Note text={note} />
    </Sheet>
  );
}

function DeleteSheet({ task, onMode, onClose, onChanged }: Props & { task: Task }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const repeats = task.recurrence !== "none";
  const del = async (scope: "one" | "series") => {
    setBusy("Deleting");
    setNote("");
    try {
      await deleteTask(task, scope);
      await onChanged();
      onClose();
    } catch (e) {
      showError(e, setNote, () => undefined);
      setBusy(null);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={label(task)}
      title="Delete this task"
      actions={
        <>
          <Button kind="s" disabled={!!busy} onClick={() => onMode("edit")}>
            Cancel
          </Button>
          {repeats ? (
            <>
              <Button kind="s" disabled={!!busy} onClick={() => del("one")}>
                This one
              </Button>
              <Button kind="s" disabled={!!busy} onClick={() => del("series")}>
                Every time
              </Button>
            </>
          ) : (
            <Button kind="s" busy={busy} onClick={() => del("one")}>
              Delete
            </Button>
          )}
        </>
      }
    >
      <p class="muted">{repeats ? `"${task.title}" repeats. Delete this one, or every time from today.` : `"${task.title}" is removed from your plan.`}</p>
      <Note text={note} />
    </Sheet>
  );
}
