// 6.10 Pillar bars with FULL-BUILD-SPEC §8.15: always Fitness, Mindset, Social,
// Looks in that order; the highest gets the green fill (ties: the first). Any
// bar may be null (no confidence row yet, or looks on an old row): empty, "—".
import { Bars } from "./Bars";

export type PillarValues = { fitness: number | null; mindset: number | null; social: number | null; looks: number | null } | null;

export function Pillars({ bars, still }: { bars: PillarValues; still?: boolean }) {
  const b = bars ?? { fitness: null, mindset: null, social: null, looks: null };
  return (
    <Bars
      still={still}
      label="Pillars"
      rows={[
        { label: "Fitness", value: b.fitness },
        { label: "Mindset", value: b.mindset },
        { label: "Social", value: b.social },
        { label: "Looks", value: b.looks },
      ]}
    />
  );
}
