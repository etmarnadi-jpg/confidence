// 6.7 Mono label: IBM Plex Mono 12px, uppercase, .06em, muted. Sits above what it names.
import type { ComponentChildren } from "preact";
import { cls } from "../lib/cls";
import "./Mono.css";

export function Mono({ as = "p", class: c, children, id }: { as?: "p" | "span" | "h3" | "div"; class?: string; children?: ComponentChildren; id?: string }) {
  const Tag = as;
  return (
    <Tag class={cls("mono", c)} id={id}>
      {children}
    </Tag>
  );
}
