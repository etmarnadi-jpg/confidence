// 6.16 Macro split: one 10px bar split into three segments (--text, --muted,
// --faint), labelled underneath in mono. Not a pie.
import { KCAL_PER_G, macroPct } from "../lib/macros";
import "./MacroSplit.css";

type Seg = { label: string; grams: number; kcal: number };

export function MacroSplit({ protein, carbs, fat }: { protein: number; carbs: number; fat: number }) {
  // The bar and the percentages are by calories (MW-1); the labels keep the grams.
  const segs: Seg[] = [
    { label: "Protein", grams: protein, kcal: Math.max(0, protein) * KCAL_PER_G.protein },
    { label: "Carbs", grams: carbs, kcal: Math.max(0, carbs) * KCAL_PER_G.carbs },
    { label: "Fat", grams: fat, kcal: Math.max(0, fat) * KCAL_PER_G.fat },
  ];
  const total = segs.reduce((s, x) => s + x.kcal, 0) || 1;
  const pct = macroPct(protein, carbs, fat);
  return (
    <div class="ms">
      <div class="ms-bar" role="img" aria-label={segs.map((s, i) => `${s.label} ${s.grams} grams, ${pct[i]} percent of the calories`).join(", ")}>
        {segs.map((s, i) => (pct[i]! > 0 ? <i key={s.label} class={`s${i}`} style={{ width: `${(s.kcal / total) * 100}%` }} /> : null))}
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
