// 6.6 Buttons. Primary "p", Secondary "s", Quiet "q". A link when `href` is set.
// Busy: same size, the label becomes the action in progress ("SAVING"), no spinner.
import type { ComponentChildren, JSX } from "preact";
import { cls } from "../lib/cls";
import "./Button.css";

type Props = {
  kind?: "p" | "s" | "q";
  href?: string;
  busy?: string | false | null;
  disabled?: boolean;
  type?: "button" | "submit";
  class?: string;
  onClick?: (e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  children?: ComponentChildren;
  id?: string;
  "aria-label"?: string;
  "aria-expanded"?: boolean;
  "aria-controls"?: string;
};

export function Button({ kind = "s", href, busy, disabled, type = "button", class: c, children, onClick, ...rest }: Props) {
  const off = disabled || !!busy;
  const label = busy || children;
  if (href && !off) {
    return (
      <a class={cls("btn", kind, c)} href={href} onClick={onClick} {...rest}>
        {label}
      </a>
    );
  }
  return (
    <button class={cls("btn", kind, c)} type={type} disabled={off} aria-busy={busy ? true : undefined} onClick={onClick} {...rest}>
      {label}
    </button>
  );
}
