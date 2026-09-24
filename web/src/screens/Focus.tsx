// 10.10 Focus `/app/focus` (§8.27, R4). Header nav current: FOCUS; header primary
// "Start session".
// - Top row 7fr 5fr: H2 "Focus", the honest sentence, the 25 / 50 / 90 MIN strip
//   (starts at the saved default length), Primary "Start session". Right:
//   key-values Today (exercises of the daily goal), Total done, Streak, Last exercise.
// - "Setup": Notifications on (Done when this browser has a push subscription, else
//   Open and the row opens Settings), Daily goal set ("6 a day", a sheet with the
//   number stepper), Session length chosen ("25 min", a sheet with the strip). Both
//   sheets save with PATCH /api/focus/settings.
// - "Past sessions": Date | Length | Result | XP, Result from R4 `result`: Done,
//   Left early, Break, Running.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { statusClass, type StatusWord } from "../components/Status";
import { Stepper } from "../components/Stepper";
import { Strip } from "../components/Strip";
import { Table } from "../components/Table";
import { LENGTHS, loadFocus, saveFocusSettings, type FocusData } from "../data/focus";
import type { FocusSession, FocusSettings } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { dayLabel } from "./Today";
import "../components/KeyValues.css";
import "./Focus.css";

const LENGTH_OPTS = LENGTHS.map((n) => ({ value: String(n), label: `${n} min` }));

const RESULT: Record<string, StatusWord> = { done: "Done", left_early: "Left early", break: "Break", running: "Running" };

/** R4 result → the word in the table. */
export function resultWord(s: FocusSession): StatusWord {
  return RESULT[s.result ?? ""] ?? (s.status === "done" ? "Done" : s.status === "broken" ? "Break" : s.status === "running" ? "Running" : "Left early");
}

/** "+30", "+10", "0". */
export function xpCell(n: number): string {
  return n > 0 ? `+${num(n)}` : "0";
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The last exercise: "14:20" today, else its day ("Tue 22 Sep"), or "—". */
export function lastExercise(iso: string | null, now = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (localDate(d) === localDate(now)) return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return dayLabel(localDate(d));
}

const skeleton = (
  <div class="sk-set">
    <Sk w="40%" h={44} />
    <Sk w="80%" />
    <Sk w="100%" h={44} />
    <Sk w="160px" h={44} />
  </div>
);

export function Focus({ search }: { search: string }) {
  useTitle("Focus");
  const { view, retry } = useData<FocusData>("focus", (signal) => loadFocus(signal), search, { zone: true });
  const online = useOnline();
  return (
    <AppShell
      area="/app/focus"
      action={
        <Button kind="p" href="/app/focus/live">
          Start session
        </Button>
      }
      note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      <DataView
        view={view}
        retry={retry}
        skeleton={skeleton}
        empty={{
          label: "No sessions yet",
          title: "Start your first session.",
          text: "Stay on this tab and earn XP.",
          action: (
            <Button kind="s" href="/app/focus/live">
              Start session
            </Button>
          ),
        }}
      >
        {(d) => <FocusView d={d} />}
      </DataView>
    </AppShell>
  );
}

function FocusView({ d }: { d: FocusData }) {
  const [settings, setSettings] = useState<FocusSettings>(d.settings);
  const [len, setLen] = useState(String(d.settings.default_length));
  const [sheet, setSheet] = useState<"goal" | "length" | null>(null);
  const j = d.journey;
  const setup: Array<{ step: string; value: string; done: boolean; open?: () => void }> = [
    { step: "Notifications on", value: d.pushOn ? "This browser" : "—", done: d.pushOn, open: d.pushOn ? undefined : () => navigate("/app/you/settings") },
    { step: "Daily goal set", value: `${settings.daily_goal} a day`, done: true, open: () => setSheet("goal") },
    { step: "Session length chosen", value: `${settings.default_length} min`, done: true, open: () => setSheet("length") },
  ];
  return (
    <>
      <section class="row split">
        <div class="tile pd fc-top">
          <h1 class="h2">Focus</h1>
          <p class="muted read">Stay on this tab and earn XP. On the web this is a timer. It cannot lock your other apps.</p>
          <Strip label="Session length" options={LENGTH_OPTS} value={len} onChange={setLen} />
          <div>
            <Button kind="p" href={`/app/focus/live?length=${len}`}>
              Start session
            </Button>
          </div>
        </div>
        <KeyValues
          items={[
            // BH-23: the goal as saved on this page, not the one the journey loaded with.
            { label: "Today", value: `${j.today_exercises} of ${settings.daily_goal}` },
            { label: "Total done", value: num(j.total_exercises) },
            { label: "Streak", value: `${j.streak_days} ${j.streak_days === 1 ? "day" : "days"}` },
            { label: "Last exercise", value: lastExercise(j.last_exercise_at) },
          ]}
        />
      </section>

      <section aria-labelledby="setup-h">
        <SectionHead id="setup-h" title="Setup" />
        <div class="tile tw">
          <Table
            caption="Setup"
            cols={[{ label: "Step", cls: "t" }, { label: "Setting", cls: "n" }, { label: "Status" }]}
            rows={setup.map((r) => {
              const word: StatusWord = r.done ? "Done" : "Open";
              return { key: r.step, onClick: r.open, label: `${r.step}, ${r.value}, ${word}`, cells: [r.step, r.value, { v: word, cls: statusClass(word) }] };
            })}
          />
        </div>
      </section>

      <section aria-labelledby="past-h">
        <SectionHead id="past-h" title="Past sessions" />
        <div class="tile tw">
          {d.sessions.length ? (
            <Table
              caption="Past sessions"
              cols={[{ label: "Date", cls: "t" }, { label: "Length", cls: "n" }, { label: "Result" }, { label: "XP", cls: "n" }]}
              rows={d.sessions.map((s) => {
                const word = resultWord(s);
                return { key: s.id, cells: [dayLabel(s.date), `${s.length_min} min`, { v: word, cls: statusClass(word) }, xpCell(s.xp_awarded)] };
              })}
            />
          ) : (
            <div class="td-empty">
              <p class="mono">Past sessions</p>
              <p class="h2">No sessions yet</p>
              <p class="muted">Your sessions show here with their result.</p>
            </div>
          )}
        </div>
      </section>

      {sheet === "goal" && (
        <SettingSheet title="Daily goal" onClose={() => setSheet(null)} onSaved={(s) => setSettings(s)} initial={settings}>
          {(v, set) => <Stepper label="Exercises a day" value={v.daily_goal} min={1} max={20} onChange={(n) => set({ ...v, daily_goal: n })} />}
        </SettingSheet>
      )}
      {sheet === "length" && (
        <SettingSheet
          title="Session length"
          onClose={() => setSheet(null)}
         
          onSaved={(s) => {
            setSettings(s);
            setLen(String(s.default_length));
          }}
          initial={settings}
        >
          {(v, set) => <Strip label="Session length" options={LENGTH_OPTS} value={String(v.default_length)} onChange={(x) => set({ ...v, default_length: Number(x) })} />}
        </SettingSheet>
      )}
    </>
  );
}

type SheetProps = {
  title: string;
  initial: FocusSettings;
  onClose: () => void;
  onSaved: (s: FocusSettings) => void;
  children: (v: FocusSettings, set: (v: FocusSettings) => void) => ComponentChildren;
};

/** A settings sheet (§8.27): one control, Primary "Save" → PATCH /api/focus/settings. */
function SettingSheet({ title, initial, onClose, onSaved, children }: SheetProps) {
  const [v, setV] = useState<FocusSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const save = async () => {
    setBusy(true);
    setNote("");
    try {
      const s = await saveFocusSettings({ daily_goal: v.daily_goal, default_length: v.default_length });
      onSaved(s);
      onClose();
    } catch (e) {
      const ui = failureOf(e);
      setNote(ui.kind === "note" || ui.kind === "fields" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label="Focus"
      title={title}
      actions={
        <Button kind="p" busy={busy ? "Saving" : null} onClick={save}>
          Save
        </Button>
      }
    >
      {children(v, setV)}
      <Note text={note} />
    </Sheet>
  );
}
