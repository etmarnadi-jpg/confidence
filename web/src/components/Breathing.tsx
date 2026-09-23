// 6.28 Breathing block: no circle. A tall tile (60% of the view, min 320px) with
// a --t3 column 40% wide in the middle that fills green from the bottom while
// breathing in, holds full, drains while breathing out, holds empty. The phase
// word in H2 above, the count in Stat below. The height moves linearly over the
// phase length. Reduced motion: no fill movement, only the word and count.
// `idle` (before Begin): the first phase's word and count over an empty column.
import "./Breathing.css";

export type Phase = "in" | "hold-full" | "out" | "hold-empty";

const WORD: Record<Phase, string> = { in: "In", "hold-full": "Hold", out: "Out", "hold-empty": "Hold" };

type Props = { phase: Phase; phaseSeconds: number; count: number; idle?: boolean };

export function Breathing({ phase, phaseSeconds, count, idle }: Props) {
  const full = !idle && (phase === "in" || phase === "hold-full");
  return (
    <div class="tile br">
      <p class="h2" aria-live="polite">
        {WORD[phase]}
      </p>
      <div class="br-col" aria-hidden="true">
        <i style={{ height: full ? "100%" : "0%", transitionDuration: !idle && (phase === "in" || phase === "out") ? `${phaseSeconds}s` : "0s" }} />
      </div>
      <p class="stat">{count}</p>
    </div>
  );
}
