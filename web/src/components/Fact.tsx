// 6.9 Fact tile: Stat number, then a 14px muted caption. Rows of 4 (2 on phones).
import type { ComponentChildren } from "preact";
import "./Fact.css";

export function Fact({ value, caption }: { value: ComponentChildren; caption: ComponentChildren }) {
  return (
    <div class="tile f">
      <b>{value}</b>
      <span>{caption}</span>
    </div>
  );
}

export function Facts({ children }: { children: ComponentChildren }) {
  return <div class="row facts">{children}</div>;
}
