// Part D (SIGNIN-CLEANUP-MARK-SPEC-2026-09-25 section D, 26 Sep 2026): the Aivorlabs mark,
// Ethan's own company (the one allowed exception to the watermark list). The symbol and the
// word "Aivorlabs", one link to the Aivorlabs site in a new tab. It takes the type and the
// colour of where it sits, and the symbol is drawn in that same colour (a mask over
// currentColor), so it never adds a second colour:
// - "bar": the marketing top bar, far right; the nav links' font, size and colour, not bold.
//   Phones (560 px and under): the symbol alone, the name still read out by the label.
// - "foot": the marketing footer; the footer's own mono type and colour.
// - "small": the sign-in and code screens and the bottom of Settings; a small quiet line.
// Nowhere else: the app stays clean.
import { cls } from "../lib/cls";
import "./AivorMark.css";

export const AIVORLABS_URL = "https://aivorlabs.etmarnadi.workers.dev";
export const AIVORLABS_LABEL = "Aivorlabs, opens in a new tab";

export function AivorMark({ kind }: { kind: "bar" | "foot" | "small" }) {
  return (
    <a class={cls("avm", `avm-${kind}`)} href={AIVORLABS_URL} target="_blank" rel="noopener" aria-label={AIVORLABS_LABEL}>
      <span class="avm-sym" aria-hidden="true" />
      <span class="avm-word">Aivorlabs</span>
    </a>
  );
}
