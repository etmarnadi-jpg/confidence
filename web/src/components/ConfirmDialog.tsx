// 6.20 Confirm dialog (destructive): the same sheet, one sentence, a Secondary
// "Cancel" and a Secondary "Delete". For account deletion the user types DELETE
// first (`typed`). No red.
import { useState } from "preact/hooks";
import { Button } from "./Button";
import { Field, Input } from "./Field";
import { Sheet } from "./Sheet";

type Props = { open: boolean; title: string; sentence: string; onCancel: () => void; onConfirm: () => void; busy?: string | null; typed?: boolean; inline?: boolean };

export function ConfirmDialog({ open, title, sentence, onCancel, onConfirm, busy, typed, inline }: Props) {
  const [text, setText] = useState("");
  const ok = !typed || text.trim() === "DELETE";
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      inline={inline}
      actions={
        <>
          <Button kind="s" onClick={onCancel}>
            Cancel
          </Button>
          <Button kind="s" disabled={!ok} busy={busy} onClick={onConfirm}>
            Delete
          </Button>
        </>
      }
    >
      <p class="muted">{sentence}</p>
      {typed && (
        <Field label="Type DELETE" id="confirm-delete">
          <Input id="confirm-delete" value={text} onValue={setText} autoComplete="off" autoCapitalize="characters" />
        </Field>
      )}
    </Sheet>
  );
}
