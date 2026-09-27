// 10.7 Train `/app/train` (§8.26, units §1.15). Header nav current: TRAIN; header
// primary "Start a workout".
// - Top row 7fr 5fr: "THIS WEEK", H2 "Train", "3 of 4 workouts done.", Primary
//   "Start a workout" (the next routine: never used, else used longest ago; an
//   empty session when there is none), Secondary "Empty session". Right:
//   key-values Volume (this week), Workouts, Best lift, Bodyweight.
// - "Routines": Routine | Exercises | Last done | Start (Secondary "Start"); the
//   routine name opens the routine sheet; Quiet "New routine".
// - "History": this week's 7 days of volume (week bars, from the workout
//   calendar) beside the month calendar (6.31); then "Volume by muscle": the 6
//   muscles with the most sets in 12 weeks, bar = sets, value = sets (§8.26).
// - "Bodyweight": the line chart and the last 7 entries, Primary "Log weight"
//   (a sheet with one number input, in the user's unit).
// - "Progress photos": photo compare (6.33) or its empty state; "Add photo" opens
//   a sheet (the photo is resized to 1024 px, §1.6); Delete asks first.
import { PHOTOS_18, usePhotosOff } from "../data/age";
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Bars } from "../components/Bars";
import { Button } from "../components/Button";
import { Calendar } from "../components/Calendar";
import { ChoiceTiles } from "../components/Choice";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, Input } from "../components/Field";
import { KeyValues } from "../components/KeyValues";
import { LineChart } from "../components/LineChart";
import { Note } from "../components/Note";
import { PhotoCompare } from "../components/PhotoCompare";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk, StateTile } from "../components/StateTile";
import { Table } from "../components/Table";
import { Upload } from "../components/Upload";
import { WeekBars } from "../components/WeekBars";
import { words } from "../data/exercises";
import {
  addPhoto,
  deletePhoto,
  loadTrain,
  loadWorkoutMonth,
  logWeight,
  shiftMonth,
  takeTrainNote,
  type TrainData,
} from "../data/train";
import type { PhotoKind, ProgressPhotoItem, Routine, WorkoutCalendar } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { resizePhoto } from "../lib/resize";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { formatVolume, formatWeight, unitLabel, weightIn, type Units } from "../units";
import { RoutineSheet } from "./RoutineSheet";
import { dayLabel } from "./Today";
import "../components/WeekBars.css";
import "./Cells.css";
import "./Marketing.css";
import "./Train.css";
import "./Coach.css";

const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-23" → "23 Sep" (chart ends). */
function shortDay(date: string): string {
  const [, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${d} ${MON[m - 1]}`;
}

/** Every day of the month, active when a workout was finished that day (6.31). */
export function monthDays(cal: WorkoutCalendar): Array<{ date: string; active: boolean }> {
  const [y, m] = cal.month.split("-").map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const on = new Set(cal.days.filter((d) => d.workouts > 0).map((d) => d.date));
  return Array.from({ length: n }, (_, i) => {
    const date = `${cal.month}-${String(i + 1).padStart(2, "0")}`;
    return { date, active: on.has(date) };
  });
}

/** The 6 muscles with the most sets (§8.26). */
export function topMuscles(by: Record<string, { sets: number }>): Array<{ label: string; value: number }> {
  return Object.entries(by)
    .filter(([, v]) => v.sets > 0)
    .sort((a, b) => b[1].sets - a[1].sets || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([k, v]) => ({ label: words(k), value: v.sets }));
}

const PHOTO_KINDS: Array<{ value: PhotoKind; label: string }> = [
  { value: "physique", label: "Physique" },
  { value: "posture", label: "Posture" },
  { value: "outfit", label: "Outfit" },
];

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="40%" h={44} />
    <Sk w="220px" />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Train({ search }: { search: string }) {
  useTitle("Train");
  const { view, retry } = useData<TrainData>("train", (signal) => loadTrain(signal), search, { zone: true });
  const online = useOnline();
  return (
    <AppShell
      area="/app/train"
      action={
        <Button kind="p" href="/app/train/live?next=1">
          Start a workout
        </Button>
      }
      note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      <DataView
        view={view}
        retry={retry}
        skeleton={skeleton}
        empty={{
          label: "No workouts yet",
          title: "Log your first set.",
          text: "Start an empty session, or build a routine first.",
          action: (
            <Button kind="s" href="/app/train/live">
              Start a workout
            </Button>
          ),
        }}
      >
        {(d) => <TrainView d={d} />}
      </DataView>
    </AppShell>
  );
}

type Sheet = { kind: "routine"; routine: Routine | null } | { kind: "weight" } | { kind: "photo" } | null;

function TrainView({ d: first }: { d: TrainData }) {
  const [d, setD] = useState(first);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [note, setNote] = useState(() => takeTrainNote());
  const [routineNote, setRoutineNote] = useState("");
  const [cal, setCal] = useState<WorkoutCalendar>(first.calendar);
  const [month, setMonth] = useState(first.calendar.month);
  const [calNote, setCalNote] = useState("");
  const u = d.units;
  const thisMonth = d.today.slice(0, 7);

  useEffect(() => {
    if (month === cal.month) return;
    let live = true;
    setCalNote("");
    loadWorkoutMonth(month)
      .then((c) => live && setCal(c))
      .catch((e: unknown) => {
        if (!live) return;
        setCalNote(failureOf(e).kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
        setMonth(cal.month);
      });
    return () => {
      live = false;
    };
  }, [month]);

  const wk = d.stats.weekly_volume[d.stats.weekly_volume.length - 1];
  const best = d.stats.bests[0];
  const weekVals = d.week.map((x) => Number(formatVolume(x.volume_kg, u).replace(/,/g, "")));
  const todayIdx = Math.max(0, d.week.findIndex((x) => x.date === d.today));
  const weekMax = Math.max(1, ...weekVals);
  const unit = unitLabel(u).toLowerCase();
  const muscles = topMuscles(d.stats.by_muscle);

  return (
    <>
      <section class="row split">
        <div class="tile pd tr-top">
          <p class="mono">This week</p>
          <h1 class="h2">Train</h1>
          <p class="muted">
            {d.workoutsDone} of {d.workoutsGoal} workouts done.
          </p>
          <div class="cta tr-cta">
            <Button kind="p" href="/app/train/live?next=1">
              Start a workout
            </Button>
            <Button kind="s" href="/app/train/live">
              Empty session
            </Button>
          </div>
          <Note text={note} />
        </div>
        <KeyValues
          items={[
            { label: "Volume", value: `${formatVolume(wk?.volume_kg ?? 0, u)} ${unit}` },
            { label: "Workout goal", value: `${d.workoutsDone} of ${d.workoutsGoal}` },
            {
              label: "Best lift",
              value: best ? (
                <>
                  {best.weight_kg > 0 ? `${formatWeight(best.weight_kg, u)} ${unit}` : `${best.reps} reps`}
                  <small class="mono tr-sub">{best.name}</small>
                </>
              ) : null,
            },
            { label: "Bodyweight", value: d.bodyweight.latest ? `${formatWeight(d.bodyweight.latest.weight_kg, u)} ${unit}` : null },
          ]}
        />
      </section>

      <section aria-labelledby="routines-h">
        <SectionHead id="routines-h" title="Routines" />
        <div class="tile tw">
          {d.routines.length ? (
            <Table
              caption="Routines"
              cols={[{ label: "Routine", cls: "t" }, { label: "Exercises", cls: "n" }, { label: "Last done", cls: "n", min: true }, { label: "Start" }]}
              rows={d.routines.map((r) => ({
                key: r.id,
                cells: [
                  <button type="button" class="tt" onClick={() => setSheet({ kind: "routine", routine: r })}>
                    {r.name}
                  </button>,
                  String(r.exercises.length),
                  d.lastDone[r.id] ? dayLabel(d.lastDone[r.id]!) : "—",
                  <Button kind="s" class="tr-start" href={`/app/train/live?routine=${encodeURIComponent(r.id)}`} aria-label={`Start ${r.name}`}>
                    Start
                  </Button>,
                ],
              }))}
            />
          ) : (
            <div class="td-empty">
              <p class="mono">Routines</p>
              <p class="h2">No routines yet</p>
              <p class="muted">Build one from the exercise list, or start an empty session.</p>
            </div>
          )}
          <div class="td-add">
            <Button kind="q" onClick={() => setSheet({ kind: "routine", routine: null })}>
              New routine
            </Button>
            <Note text={routineNote} />
          </div>
        </div>
      </section>

      <section aria-labelledby="history-h">
        <SectionHead id="history-h" title="History" />
        <div class="row split tr-hist">
          <div class="tile chart">
            <p class="mono">This week, volume · {unitLabel(u)}</p>
            <WeekBars
              values={weekVals.map((v, i) => (i <= todayIdx ? v : null))}
              labels={["M", "T", "W", "T", "F", "S", "S"]}
              current={todayIdx}
              max={weekMax}
              ariaLabel={`Volume by day: ${weekVals
                .slice(0, todayIdx + 1)
                .map((v, i) => `${DAY[i]} ${num(v)} ${unit}`)
                .join(", ")}`}
            />
          </div>
          <div class="tr-cal">
            <Calendar
              month={cal.month}
              days={monthDays(cal)}
              today={d.today}
              onPrev={() => setMonth(shiftMonth(cal.month, -1))}
              onNext={() => setMonth(shiftMonth(cal.month, 1))}
              nextDisabled={cal.month >= thisMonth}
            />
            <Note text={calNote} />
          </div>
        </div>
        <div class="tile pd tr-mus">
          <p class="mono">Volume by muscle · sets, 12 weeks</p>
          {muscles.length ? <Bars label="Sets by muscle" rows={muscles} max={muscles[0]!.value} /> : <p class="muted">No sets logged in the last 12 weeks.</p>}
        </div>
      </section>

      <BodyweightSection d={d} onLog={() => setSheet({ kind: "weight" })} />

      <PhotosSection photos={d.photos} onAdd={() => setSheet({ kind: "photo" })} onPhotos={(photos) => setD((x) => ({ ...x, photos }))} />

      {sheet?.kind === "routine" && (
        <RoutineSheet
          routine={sheet.routine}
          onClose={() => setSheet(null)}
          onSaved={(r) => {
            const id = sheet.routine?.id;
            setD((x) => ({
              ...x,
              routines: r ? (id ? x.routines.map((y) => (y.id === id ? r : y)) : [...x.routines, r]) : x.routines.filter((y) => y.id !== id),
            }));
            setRoutineNote(r ? "Saved." : "Deleted.");
            setSheet(null);
          }}
        />
      )}
      {sheet?.kind === "weight" && (
        <WeightSheet
          units={u}
          today={d.today}
          last={d.bodyweight.latest?.weight_kg ?? null}
          onClose={() => setSheet(null)}
          onSaved={(bodyweight) => {
            setD((x) => ({ ...x, bodyweight }));
            setSheet(null);
          }}
        />
      )}
      {sheet?.kind === "photo" && (
        <PhotoSheet
          today={d.today}
          onClose={() => setSheet(null)}
          onSaved={(photos) => {
            setD((x) => ({ ...x, photos }));
            setSheet(null);
          }}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------ bodyweight

function BodyweightSection({ d, onLog }: { d: TrainData; onLog: () => void }) {
  const u = d.units;
  const items = d.bodyweight.items;
  const vals = items.map((x) => Number(formatWeight(x.weight_kg, u).replace(/,/g, "")));
  const last7 = [...items].reverse().slice(0, 7);
  return (
    <section aria-labelledby="bw-h">
      <SectionHead id="bw-h" title="Bodyweight" />
      <div class="row split">
        <div class="tile chart">
          <p class="mono">Bodyweight · {unitLabel(u)}</p>
          {items.length ? (
            <LineChart
              values={vals}
              ends={[shortDay(items[0]!.date), shortDay(items[items.length - 1]!.date)]}
              ariaLabel={`Bodyweight from ${dayLabel(items[0]!.date)} to ${dayLabel(items[items.length - 1]!.date)}: ${vals[0]} to ${vals[vals.length - 1]} ${unitLabel(u).toLowerCase()}`}
            />
          ) : (
            <p class="muted tr-none">No weight logged yet.</p>
          )}
        </div>
        <div class="tile tw tr-bw">
          {last7.length > 0 && (
            <Table
              caption="Last 7 weigh-ins"
              cols={[{ label: "Date", cls: "t" }, { label: unitLabel(u), cls: "n" }]}
              rows={last7.map((x) => ({ key: x.id, cells: [dayLabel(x.date), formatWeight(x.weight_kg, u)] }))}
            />
          )}
          <div class="tr-bw-act">
            <Button kind="p" onClick={onLog}>
              Log weight
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function WeightSheet({ units, today, last, onClose, onSaved }: { units: Units; today: string; last: number | null; onClose: () => void; onSaved: (b: TrainData["bodyweight"]) => void }) {
  const [v, setV] = useState(last === null ? "" : formatWeight(last, units).replace(/,/g, ""));
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const lo = units === "imperial" ? 45 : 20;
  const hi = units === "imperial" ? 880 : 400;
  const save = async () => {
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n) || n < lo || n > hi) {
      setErr(`Enter a weight between ${lo} and ${hi} ${unitLabel(units).toLowerCase()}.`);
      return;
    }
    setErr(null);
    setNote("");
    setBusy(true);
    try {
      onSaved(await logWeight(today, weightIn(n, units)));
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") setErr(Object.values(ui.fields)[0] ?? "");
      else if (ui.kind === "note") setNote(ui.text);
      else setNote(ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={`Bodyweight · ${dayLabel(today)}`}
      title="Log weight"
      actions={
        <Button kind="p" busy={busy ? "Saving" : null} disabled={!v.trim()} onClick={save}>
          Save
        </Button>
      }
    >
      <Field label={`Weight (${unitLabel(units)})`} id="bw-in" error={err}>
        <Input id="bw-in" value={v} onValue={setV} inputMode="decimal" autoComplete="off" invalid={!!err} />
      </Field>
      <Note text={note} />
    </Sheet>
  );
}

// ------------------------------------------------------------------ progress photos

function photoLabel(p: ProgressPhotoItem): string {
  const k = PHOTO_KINDS.find((x) => x.value === p.kind)?.label ?? words(String(p.kind));
  return `${dayLabel(p.taken_on)} · ${k}`;
}

function PhotosSection({ photos, onAdd, onPhotos }: { photos: ProgressPhotoItem[]; onAdd: () => void; onPhotos: (p: ProgressPhotoItem[]) => void }) {
  // Oldest on the left, newest on the right.
  const [left, setLeft] = useState(photos[photos.length - 1]?.id ?? "");
  const [right, setRight] = useState(photos[0]?.id ?? "");
  const [del, setDel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const photosOff = usePhotosOff();
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!photos.some((p) => p.id === left)) setLeft(photos[photos.length - 1]?.id ?? "");
    if (!photos.some((p) => p.id === right)) setRight(photos[0]?.id ?? "");
  }, [photos]);
  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      onPhotos(await deletePhoto(del));
      setNote("Deleted.");
    } catch (e) {
      const ui = failureOf(e);
      setNote(ui.kind === "note" ? ui.text : "That did not load. Your data is safe.");
    } finally {
      setBusy(false);
      setDel(null);
    }
  };
  // Final fixes 2/5: 13 to 17, progress photos are off.
  if (photosOff)
    return (
      <section aria-labelledby="pp-h">
        <SectionHead id="pp-h" title="Progress photos" />
        <div class="tile pd tr-pp-act">
          <p class="photos-18">{PHOTOS_18}</p>
        </div>
      </section>
    );
  return (
    <section aria-labelledby="pp-h">
      <SectionHead id="pp-h" title="Progress photos" />
      {photos.length ? (
        <>
          <PhotoCompare
            photos={photos.map((p) => ({ id: p.id, date: p.taken_on, label: photoLabel(p), url: p.url }))}
            left={left}
            right={right}
            onPick={(side, id) => (side === "left" ? setLeft(id) : setRight(id))}
            onDelete={(id) => setDel(id)}
          />
          <div class="tile pd tr-pp-act">
            <Button kind="s" onClick={onAdd}>
              Add photo
            </Button>
            <Note text={note} />
          </div>
        </>
      ) : (
        <StateTile
          kind="empty"
          empty={{
            label: "Progress photos",
            title: "No photos yet",
            text: "One photo a week shows the change better than the mirror.",
            action: (
              <Button kind="s" onClick={onAdd}>
                Add photo
              </Button>
            ),
          }}
        />
      )}
      {del && <ConfirmDialog open title="Delete this photo" sentence="The photo is removed for good." onCancel={() => setDel(null)} onConfirm={remove} busy={busy ? "Deleting" : null} />}
    </section>
  );
}

function PhotoSheet({ today, onClose, onSaved }: { today: string; onClose: () => void; onSaved: (p: ProgressPhotoItem[]) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<PhotoKind>("physique");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const save = async () => {
    if (!file) return;
    setBusy(true);
    setNote("");
    try {
      const r = await resizePhoto(file);
      onSaved(await addPhoto(kind, today, r.base64, r.preview));
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind === "error" && ui.text) setNote(ui.text);
      else setNote(ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={`Progress photo · ${dayLabel(today)}`}
      title="Add a progress photo"
      actions={
        <Button kind="p" busy={busy ? "Saving" : null} disabled={!file} onClick={save}>
          Save photo
        </Button>
      }
    >
      <Upload id="pp-file" label="Photo" onPick={setFile} />
      <ChoiceTiles label="Kind" options={PHOTO_KINDS} value={kind} onChange={(v) => setKind(v as PhotoKind)} />
      <Note text={note} />
    </Sheet>
  );
}
