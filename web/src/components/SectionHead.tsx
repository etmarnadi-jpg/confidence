// §5 Section head: heading left, one-sentence sub-line right on wide screens,
// wrapping under it on narrow ones.
import type { ComponentChildren } from "preact";

export function SectionHead({ title, sub, id }: { title: string; sub?: ComponentChildren; id?: string }) {
  return (
    <div class="sh">
      <h2 id={id}>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}
