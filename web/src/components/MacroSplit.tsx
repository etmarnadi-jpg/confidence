// 6.16 Macro split: one 10px bar split into three segments (--text, --muted,
// --faint), labelled underneath in mono. Not a pie.
import "./MacroSplit.css";

type Seg = { label: string; grams: number };

export function MacroSplit({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  const segs: Seg[] = [
    { label: "Protein", grams: protein },
    { label: "Carbs", grams: carbs },
    { label: "Fat", grams: fat },
  ];
  const total = segs.reduce((s, x) => s + Math.max(0, x.grams), 0) || 1;
  const pct = segs.map((s) => Math.round((Math.max(0, s.grams) / total) * 100));
  return (
    <div class="ms">
      <div class="ms-bar" role="img" aria-label={segs.map((s, i) => `${s.label} ${s.grams} grams, ${pct[i]} percent`).join(", ")}>
        {segs.map((s, i) => (pct[i]! > 0 ? <i key={s.label} class={`s${i}`} style={{ width: `${(Math.max(0, s.grams) / total) * 100}%` }} /> : null))}
      </div>
      <div class="ms-lab">
        {segs.map((s, i) => (
          <span key={s.label}>
            <i class={`k s${i}`} />
            {s.label} {s.grams} G · {pct[i]}%
          </span>
        ))}
      </div>
    </div>
  );
}
