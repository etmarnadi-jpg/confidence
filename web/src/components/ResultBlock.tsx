// 6.26 Result block (every scan), as amended by FULL-BUILD-SPEC §8.3 and §8.4:
// top row 7fr 5fr: the left tile holds the mono label, the Score-size number with
// its unit in mono beside it, and a one-sentence summary; the right tile holds
// the tool's side content (pillar bars, a table, a Stat). The tool's own tiles
// follow (`children`). Every scan ends with the footer line "NOT MEDICAL ADVICE.
// AI GUESS." and the action row: Secondary "Share as image", Quiet "Delete",
// and a mono line "Photo kept" / "Photo not kept". The "Save to my progress"
// toggle is not here: it sits in the input tile above the Scan button (§8.3).
import type { ComponentChildren } from "preact";
import { Button } from "./Button";
import "./ResultBlock.css";

type Props = {
  label: string;
  score: string | number | null;
  unit?: string;
  summary?: string;
  extra?: ComponentChildren;
  side: ComponentChildren;
  children?: ComponentChildren;
  photoKept: boolean | null;
  onShare?: () => void;
  /** No Delete button when absent (a voice session has no delete route). */
  onDelete?: () => void;
  /** "stat": the number in Stat size (posture's "3 issues", §8.4). */
  size?: "score" | "stat";
  /** The note line under the action row ("Saved.", "Deleted."). */
  note?: ComponentChildren;
  /** The right tile holds a table: table-tile padding (6.12). */
  sideTable?: boolean;
};

export function ResultBlock({ label, score, unit, summary, extra, side, children, photoKept, onShare, onDelete, size = "score", note, sideTable }: Props) {
  return (
    <>
      <div class="row split">
        <div class="tile pd rb-main">
          <p class="mono">{label}</p>
          <div class={size === "stat" ? "rb-score rb-stat" : "rb-score"}>
            <b>{score === null ? "—" : score}</b>
            {unit && <span class="mono">{unit}</span>}
          </div>
          {summary && <p class="muted read">{summary}</p>}
          {extra}
        </div>
        <div class={sideTable ? "tile tw rb-side" : "tile pd rb-side"}>{side}</div>
      </div>
      {children}
      <div class="tile pd rb-foot">
        <p class="rb-note">NOT MEDICAL ADVICE. AI GUESS.</p>
        <div class="rb-act">
          <Button kind="s" onClick={onShare}>
            Share as image
          </Button>
          {onDelete && (
            <Button kind="q" onClick={onDelete}>
              Delete
            </Button>
          )}
          {photoKept !== null && <span class="mono">{photoKept ? "Photo kept" : "Photo not kept"}</span>}
        </div>
        {note}
      </div>
    </>
  );
}
