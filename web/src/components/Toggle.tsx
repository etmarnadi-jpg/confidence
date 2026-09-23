// 6.22 Toggle: a 44x26 track (radius 4, --t3 off, green on) with a 20x20 knob
// (radius 3, --text off, black on). Label to the left in body 16px. A real
// <input type="checkbox" role="switch"> underneath.
import "./Toggle.css";

type Props = { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; id?: string };

export function Toggle({ label, checked, onChange, disabled, id }: Props) {
  return (
    <label class="tg">
      <span class="tgl">{label}</span>
      <input type="checkbox" role="switch" class="vh" id={id} checked={checked} disabled={disabled} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="trk" aria-hidden="true">
        <span class="knob" />
      </span>
    </label>
  );
}
