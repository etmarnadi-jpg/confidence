// 6.1 Tile: the only surface. Never nested. `pad`: "d" data tile (20px 22px,
// 16px on phones), "h" hero tile, "t" table tile.
import type { ComponentChildren, JSX } from "preact";
import { cls } from "../lib/cls";
import "./Tile.css";

type Props = {
  as?: "div" | "section" | "article";
  pad?: "d" | "h" | "t";
  class?: string;
  id?: string;
  style?: JSX.CSSProperties;
  children?: ComponentChildren;
  "aria-label"?: string;
  "aria-busy"?: boolean;
};

export function Tile({ as = "div", pad, class: c, children, ...rest }: Props) {
  const Tag = as;
  return (
    <Tag class={cls("tile", pad === "d" && "pd", pad === "h" && "ph", pad === "t" && "tw", c)} {...rest}>
      {children}
    </Tag>
  );
}
