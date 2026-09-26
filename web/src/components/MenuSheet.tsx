// 6.4 Menu button and sheet (860px and under). The button is 38px, --t2, "Menu"
// which becomes "Close" when open, with aria-expanded / aria-controls. The sheet
// sits fixed under the header: full-width link tiles, cond 700 22px, a green mono
// index on the right (01, 02...). A tap on a link or Escape closes it.
// Part D: `brand` ends the sheet with the small Aivorlabs mark, shown only on phones under
// 390 px, where the top bar has no room for it (AivorMark.css).
import { useEffect } from "preact/hooks";
import { AivorMark } from "./AivorMark";
import type { NavItem } from "./SegNav";
import "./MenuSheet.css";

export function MenuButton({ open, onToggle, controls, demo }: { open: boolean; onToggle: () => void; controls: string; demo?: boolean }) {
  return (
    <button type="button" class={demo ? "menu demo" : "menu"} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      {open ? "Close" : "Menu"}
    </button>
  );
}

type Props = { id: string; open: boolean; items: NavItem[]; onClose: () => void; label: string; demo?: boolean; brand?: boolean };

export function MenuSheet({ id, open, items, onClose, label, demo, brand }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <nav class={`sheet${open ? " open" : ""}${demo ? " demo" : ""}`} id={id} aria-label={label}>
      {items.map((it, i) => (
        <a key={it.href} href={it.href} onClick={onClose}>
          {it.label}
          <span>{String(i + 1).padStart(2, "0")}</span>
        </a>
      ))}
      {brand && (
        <p class="sheet-mark">
          <AivorMark kind="small" />
        </p>
      )}
    </nav>
  );
}
