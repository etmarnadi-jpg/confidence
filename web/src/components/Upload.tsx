// 6.25 Upload (scans): 220px tall (160px on phones), a mono label on top and a
// --t2 inner area (radius 4) with "ADD PHOTO" and the sentence. Tap opens the
// camera or files. After picking, the photo fills the inner area (cover) with a
// Quiet "Change". Dragging a file over it on desktop turns the area --t3. No
// dashed border. It sits inside a tile, so it is not a tile itself.
import { useEffect, useRef, useState } from "preact/hooks";
import { cls } from "../lib/cls";
import { Button } from "./Button";
import { Note } from "./Note";
import { PHOTO_NOTE, PHOTO_TYPES, photoTypeOk } from "../lib/photo-types";
import "./Upload.css";



type Props = { label: string; onPick: (file: File | null) => void; id: string; preview?: string | null };

export function Upload({ label, onPick, id, preview: given }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  const take = (f: File | null | undefined) => {
    if (!f) return;
    if (!photoTypeOk(f.type)) {
      setNote(PHOTO_NOTE);
      if (input.current) input.current.value = "";
      return;
    }
    setNote("");
    setUrl(URL.createObjectURL(f));
    onPick(f);
  };
  const shown = url ?? given ?? null;
  return (
    <div class="up">
      <label class="mono" for={id}>
        {label}
      </label>
      <div
        class={cls("up-area", over && "over", shown && "has")}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer?.files?.[0]);
        }}
      >
        {shown ? (
          <>
            <img src={shown} alt={label} />
            <Button kind="q" class="up-change" onClick={() => input.current?.click()}>
              Change
            </Button>
          </>
        ) : (
          <button type="button" class="up-add" onClick={() => input.current?.click()}>
            <span class="up-big">Add photo</span>
            <span class="muted">JPG, PNG or WebP. Kept only if you save it.</span>
          </button>
        )}
        <input ref={input} id={id} class="vh" type="file" accept={PHOTO_TYPES.join(",")} onChange={(e) => take((e.currentTarget as HTMLInputElement).files?.[0])} />
      </div>
      {note && <Note text={note} />}
    </div>
  );
}
