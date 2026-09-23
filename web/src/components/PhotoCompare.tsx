// 6.33 Photo compare (progress photos): two tiles side by side (stacked under
// 560px), each with the photo at 3:4 and its date in a mono label above. A date
// select under each, and a Quiet "Delete" (the caller confirms, 6.20).
import { Button } from "./Button";
import { Select } from "./Field";
import "./PhotoCompare.css";

export type ProgressPhoto = { id: string; date: string; label: string; url: string | null };

type Props = {
  photos: ProgressPhoto[];
  left: string;
  right: string;
  onPick: (side: "left" | "right", id: string) => void;
  onDelete: (id: string) => void;
};

export function PhotoCompare({ photos, left, right, onPick, onDelete }: Props) {
  const opts = photos.map((p) => ({ value: p.id, label: p.label }));
  const side = (which: "left" | "right", id: string) => {
    const p = photos.find((x) => x.id === id) ?? photos[0];
    if (!p) return null;
    return (
      <div class="tile pd pc">
        <p class="mono">{p.label}</p>
        <div class="pc-ph">{p.url ? <img src={p.url} alt={`Progress photo, ${p.label}`} /> : null}</div>
        <Select id={`pc-${which}`} value={p.id} onValue={(v) => onPick(which, v)} options={opts} />
        <div>
          <Button kind="q" onClick={() => onDelete(p.id)}>
            Delete
          </Button>
        </div>
      </div>
    );
  };
  return (
    <div class="row pcs">
      {side("left", left)}
      {side("right", right)}
    </div>
  );
}
