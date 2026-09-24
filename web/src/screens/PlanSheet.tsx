// FULL-BUILD-SPEC §8.30, "New plan" on Today (10.4): a sheet (6.20) with H2 "Plan this
// week again", a textarea "What happened this week" prefilled from the week's note
// (GET /api/plan/week → plan.note; saved with PUT /api/plan/note), and Primary "Make
// a new plan" → POST /api/plan/generate { note }, busy "PLANNING". One a day: a 429
// limit_reached shows the Limit tile's plan sentence in the sheet (§8.19).
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { Field, Textarea } from "../components/Field";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { LIMIT_SENTENCE } from "../components/StateTile";
import { loadPlanNote, newPlan } from "../data/today";
import { busyLabel, useWait } from "../lib/wait";

type Props = { onClose: () => void; onDone: () => Promise<void> };

export function PlanSheet({ onClose, onDone }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // BH-16: "Waiting" while the model is busy and the call waits to try again.
  const [label, setLabel] = useState("Planning");
  const { waiting } = useWait();
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    loadPlanNote()
      .then((t) => {
        if (live && t) setText((cur) => cur || t);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const make = async () => {
    setBusy(true);
    setNote("");
    try {
      await newPlan(text, busyLabel(setLabel, "Planning"));
      await onDone();
      onClose();
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "limit") setLimit(ui.limit);
      else if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind === "coach") setNote("The coach is resting. Everything else works.");
      else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
      else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Plan this week again"
      actions={
        <>
          <Button kind="q" onClick={onClose}>
            Cancel
          </Button>
          <span class="dlg-sp" />
          <Button kind="p" disabled={limit !== null || waiting} busy={busy ? label : null} onClick={make}>
            Make a new plan
          </Button>
        </>
      }
    >
      <Field label="What happened this week" id="ps-note">
        <Textarea id="ps-note" value={text} onValue={setText} maxLength={1000} disabled={busy} />
      </Field>
      {limit !== null && (
        <div class="ps-limit" role="status">
          <p class="mono">Daily limit</p>
          <p class="stat-s">
            {limit} of {limit}
          </p>
          <p class="muted">{LIMIT_SENTENCE.plan_regen}</p>
        </div>
      )}
      <Note text={note} />
    </Sheet>
  );
}
