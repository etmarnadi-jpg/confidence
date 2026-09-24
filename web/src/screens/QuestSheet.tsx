// FULL-BUILD-SPEC §8.30, the quests on Today (10.4):
// - "Add a quest" (hidden when 6 are active): a sheet (6.20) with the mono label
//   "THIS WEEK · 150 XP", H2 "Add a quest", the title input ("Quest"), the metric as
//   choice tiles, the target as the number stepper (3-100, default 3; 8.33) and Primary
//   "Add quest" → POST /api/quests { custom_title, metric, target }.
// - A quest row opens a sheet: the title as H2, its progress line, and a Secondary
//   "Remove this quest" with the confirm pattern (Cancel / Remove) →
//   DELETE /api/quests/:key.
import { useState } from "preact/hooks";
import { failureOf } from "../api";
import { Bar } from "../components/Bar";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { Field, Input } from "../components/Field";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { Stepper } from "../components/Stepper";
import { addQuest, QUEST_METRICS, removeQuest } from "../data/today";
import type { Quest } from "../data/types";
import "./TaskSheet.css";

export type QuestMode = { mode: "add" } | { mode: "view"; key: string } | { mode: "remove"; key: string };

type Props = {
  open: QuestMode;
  quests: Quest[];
  onMode: (m: QuestMode) => void;
  onClose: () => void;
  /** This week's quests after an add or a remove. */
  onItems: (items: Quest[]) => void;
};

function noteOf(e: unknown): string {
  const ui = failureOf(e);
  if (ui.kind === "note" || ui.kind === "fields") return ui.text;
  if (ui.kind === "offline") return "Connect to the internet to load this.";
  if (ui.kind === "error") return ui.text ?? "That did not load. Your data is safe.";
  return "";
}

/** The inline 8px bar and "2 of 3" (10.4). */
export function QuestProgress({ q }: { q: Quest }) {
  const n = Math.min(q.progress, q.target);
  return (
    <span class="qp">
      <Bar pct={q.target ? (n / q.target) * 100 : 0} />
      <span class="data">
        {n} of {q.target}
      </span>
    </span>
  );
}

export function QuestSheet(p: Props) {
  if (p.open.mode === "add") return <AddQuest {...p} />;
  const key = p.open.key;
  const q = p.quests.find((x) => x.key === key);
  if (!q) return null;
  return p.open.mode === "remove" ? <RemoveQuest {...p} q={q} /> : <ViewQuest {...p} q={q} />;
}

function AddQuest({ onClose, onItems }: Props) {
  const [title, setTitle] = useState("");
  const [metric, setMetric] = useState("tasks");
  const [target, setTarget] = useState(3);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const ok = !!title.trim() && !busy;
  const add = async () => {
    if (!ok) return;
    setBusy(true);
    setNote("");
    setErrs({});
    try {
      onItems(await addQuest(title, metric, target));
      onClose();
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") setErrs({ title: ui.fields.custom_title ?? Object.values(ui.fields)[0] ?? "" });
      else setNote(noteOf(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label="This week · 150 XP"
      title="Add a quest"
      actions={
        <>
          <Button kind="q" onClick={onClose}>
            Cancel
          </Button>
          <span class="dlg-sp" />
          <Button kind="p" disabled={!ok} busy={busy ? "Adding" : null} onClick={add}>
            Add quest
          </Button>
        </>
      }
    >
      <form
        class="ts-form"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Field label="Quest" id="qs-title" error={errs.title}>
          <Input id="qs-title" value={title} onValue={setTitle} maxLength={80} invalid={!!errs.title} />
        </Field>
        <div class="fl">
          <Mono as="span">Metric</Mono>
          <ChoiceTiles label="Metric" options={QUEST_METRICS} value={metric} onChange={setMetric} />
        </div>
        <div class="fl">
          <Mono as="span">Target</Mono>
          <Stepper label="Target" min={3} max={100} value={target} onChange={setTarget} />
        </div>
      </form>
      <Note text={note} />
    </Sheet>
  );
}

function ViewQuest({ q, onMode, onClose }: Props & { q: Quest }) {
  return (
    <Sheet
      open
      onClose={onClose}
      label={`This week · ${q.xp} XP`}
      title={q.title}
      actions={
        <Button kind="s" onClick={() => onMode({ mode: "remove", key: q.key })}>
          Remove this quest
        </Button>
      }
    >
      <QuestProgress q={q} />
      {q.description && <p class="muted">{q.description}</p>}
    </Sheet>
  );
}

function RemoveQuest({ q, onMode, onClose, onItems }: Props & { q: Quest }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const remove = async () => {
    setBusy(true);
    setNote("");
    try {
      onItems(await removeQuest(q.key));
      onClose();
    } catch (e) {
      setNote(noteOf(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={`This week · ${q.xp} XP`}
      title={q.title}
      actions={
        <>
          <Button kind="s" disabled={busy} onClick={() => onMode({ mode: "view", key: q.key })}>
            Cancel
          </Button>
          <Button kind="s" busy={busy ? "Removing" : null} onClick={remove}>
            Remove
          </Button>
        </>
      }
    >
      <p class="muted">This quest is removed from this week.</p>
      <Note text={note} />
    </Sheet>
  );
}
