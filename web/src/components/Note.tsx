// 6.23 Note line: mono 500 12px/1.4, green, .04em, aria-live polite, empty until
// something happens. Replaces toasts, pop-ups and snackbars.
import "./Note.css";

export function Note({ text, id }: { text?: string | null; id?: string }) {
  return (
    <p class="note" id={id} aria-live="polite">
      {text ?? ""}
    </p>
  );
}
