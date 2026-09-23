// 6.9 Key-value tiles: mono label, then the Stat small number 6px below, in a
// `1fr 1fr` grid of tiles.
import type { ComponentChildren } from "preact";
import "./KeyValues.css";

export type KV = { label: string; value: ComponentChildren };

export function KeyValues({ items }: { items: KV[] }) {
  return (
    <div class="kv">
      {items.map((it) => (
        <div class="tile" key={it.label}>
          <span class="mono">{it.label}</span>
          <b>{it.value === null || it.value === undefined ? "—" : it.value}</b>
        </div>
      ))}
    </div>
  );
}
