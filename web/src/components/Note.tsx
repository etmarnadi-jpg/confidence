// 6.23 Note line: mono 500 12px/1.4, green, .04em, aria-live polite, empty until
// something happens. Replaces toasts, pop-ups and snackbars.
// Part D carry-over (26 Sep 2026): `err` shows a failure in the field-error style
// (Field.css .fe: the text colour), never the accent green, which reads as success.
import "./Note.css";

export function Note({ text, id, err }: { text?: string | null; id?: string; err?: boolean }) {
  return (
    <p class={err && text ? "note err" : "note"} id={id} aria-live="polite">
      {text ?? ""}
    </p>
  );
}
