// 6.20 Dialog and task sheet. Phones: a sheet from the bottom, full width, max
// 88% of the view height, scrolls inside, --scrim behind. Over 860px: a 440px
// panel (capped at 40vw) on the right, full height under the header. Top: mono
// label, the title in H2, content, then a pinned action row with the primary
// action on the right. Close: Quiet "Close", Escape, or a tap on the scrim.
// Focus is trapped inside and returns to the opener. Appears instantly.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { Button } from "./Button";
import "./Sheet.css";

type Props = {
  open: boolean;
  onClose: () => void;
  label?: string;
  title: string;
  children?: ComponentChildren;
  actions?: ComponentChildren;
  /** Demo only (/dev/components): drawn in place, not over the page. */
  inline?: boolean;
};

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

let seq = 0;

export function Sheet({ open, onClose, label, title, children, actions, inline }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useRef(`dlg-${++seq}`).current;
  // A layout effect runs right after the sheet is put in the page, before the browser
  // handles the next key press: a fast Tab cannot move focus before the opener is known.
  useLayoutEffect(() => {
    if (!open || inline) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const a = items[0]!;
      const z = items[items.length - 1]!;
      if (e.shiftKey && (document.activeElement === a || !el.contains(document.activeElement))) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && (document.activeElement === z || !el.contains(document.activeElement))) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, inline]);
  if (!open) return null;
  return (
    <>
      {!inline && <div class="scrim" onClick={onClose} />}
      <div class={inline ? "dlg inline" : "dlg"} role="dialog" aria-modal={inline ? undefined : true} aria-labelledby={titleId} ref={box}>
        <div class="dlg-body">
          <div class="dlg-top">
            {label ? <p class="mono">{label}</p> : <span />}
            <Button kind="q" onClick={onClose}>
              Close
            </Button>
          </div>
          <h2 id={titleId}>{title}</h2>
          <div class="dlg-in">{children}</div>
        </div>
        {actions && <div class="dlg-act">{actions}</div>}
      </div>
    </>
  );
}
