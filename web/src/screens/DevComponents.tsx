// /dev/components (TEST build only, VITE_DEV_ROUTES=1): every component of
// design spec §6 and FULL-BUILD-SPEC §8, in every state, on sample data. The
// "Data view" section follows `?state=` like every data view in the app.
import { useEffect, useState } from "preact/hooks";
import { Bars } from "../components/Bars";
import { BadgeGrid } from "../components/BadgeGrid";
import { BigNumber } from "../components/BigNumber";
import { BottomBar, APP_NAV } from "../components/BottomBar";
import { Breathing, type Phase } from "../components/Breathing";
import { Button } from "../components/Button";
import { Calendar, type CalDay } from "../components/Calendar";
import { Chat, type ChatMessage } from "../components/Chat";
import { Box, Checkbox } from "../components/Checkbox";
import { Chips } from "../components/Chips";
import { ChoiceTiles } from "../components/Choice";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Fact, Facts } from "../components/Fact";
import { Field, Input, Select, Textarea } from "../components/Field";
import { Header } from "../components/Header";
import { Camera, Close, Mic, Pause, Play, Tick } from "../components/Icons";
import { KeyValues } from "../components/KeyValues";
import { LineChart } from "../components/LineChart";
import { MacroSplit } from "../components/MacroSplit";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { PhotoCompare } from "../components/PhotoCompare";
import { Pillars } from "../components/Pillars";
import { RankMark } from "../components/RankMark";
import { ResultBlock } from "../components/ResultBlock";
import { Scale } from "../components/Scale";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Status, statusClass, type StatusWord } from "../components/Status";
import { Stepper } from "../components/Stepper";
import { Strip } from "../components/Strip";
import { StateTile, LIMIT_SENTENCE } from "../components/StateTile";
import { SummaryStrip } from "../components/SummaryStrip";
import { Table } from "../components/Table";
import { Tag } from "../components/Tag";
import { Timer } from "../components/Timer";
import { Toggle } from "../components/Toggle";
import { Upload } from "../components/Upload";
import { WeekBars } from "../components/WeekBars";
import { XpLine } from "../components/XpLine";
import { forcedState, isMock, STATES } from "../data/mode";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { marketing, samples } from "../mock";
import { sampleWeek } from "../content";
import { useTitle } from "../router";
import { siteNav } from "../shell/site";
import "./DevComponents.css";

type Task = { id: string; title: string; min: number; xp: number; done: boolean; skipped?: boolean };

function TaskTable() {
  const [tasks, setTasks] = useState<Task[]>([
    { id: "a", title: "Wake at the same time", min: 1, xp: 15, done: true },
    { id: "b", title: "Firm greeting", min: 5, xp: 15, done: false },
    { id: "c", title: "Self-talk check", min: 5, xp: 15, done: false, skipped: true },
    { id: "d", title: "Core circuit", min: 10, xp: 25, done: false },
  ]);
  const flip = (id: string) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, done: !t.done, skipped: false } : t)));
  const done = tasks.filter((t) => t.done);
  const xp = done.reduce((s, t) => s + t.xp, 0);
  const all = tasks.reduce((s, t) => s + t.xp, 0);
  return (
    <div class="tile tw">
      <Table
        caption="Tasks"
        cols={[{ label: "Done", hide: true }, { label: "Task", cls: "t" }, { label: "Min", cls: "n", min: true }, { label: "XP", cls: "n" }, { label: "Status" }]}
        groups={[
          {
            label: "Afternoon",
            rows: tasks.map((t) => {
              const word: StatusWord = t.done ? "Done" : t.skipped ? "Skipped" : "Open";
              return {
                key: t.id,
                cls: t.done ? "done" : undefined,
                onClick: () => flip(t.id),
                label: `${t.title}, ${word}`,
                cells: [{ v: <Box on={t.done} />, cls: "cbx" }, t.title, String(t.min), String(t.xp), { v: word, cls: statusClass(word) }],
              };
            }),
          },
        ]}
      />
      <SummaryStrip left={`${done.length} of ${tasks.length} done · ${Math.round((done.length / tasks.length) * 100)}%`} right={`${xp} / ${all} XP`} />
    </div>
  );
}

const BOX: Array<{ phase: Phase; s: number }> = [
  { phase: "in", s: 4 },
  { phase: "hold-full", s: 4 },
  { phase: "out", s: 4 },
  { phase: "hold-empty", s: 4 },
];

function BreathingDemo() {
  const [i, setI] = useState(0);
  const [count, setCount] = useState(4);
  useEffect(() => {
    const t = setInterval(() => {
      setCount((c) => {
        if (c > 1) return c - 1;
        setI((x) => (x + 1) % BOX.length);
        return 4;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);
  const p = BOX[i]!;
  return <Breathing phase={p.phase} phaseSeconds={p.s} count={count} />;
}

function month(): { month: string; days: CalDay[]; today: string } {
  const days: CalDay[] = [];
  for (let d = 1; d <= 30; d++) {
    const date = `2026-09-${String(d).padStart(2, "0")}`;
    const active = d < 23 && d !== 21 && d !== 9 && d !== 10;
    days.push({ date, active: active || d === 23, frozen: d === 21 });
  }
  return { month: "2026-09", days, today: "2026-09-23" };
}

/** A sample data view for the `?state=` switch: the leaderboard. */
function DataViewDemo({ search }: { search: string }) {
  const { view, retry } = useData("dev:friends", () => Promise.resolve(samples.friends), search);
  return (
    <DataView
      view={view}
      retry={retry}
      empty={{ label: "No friends yet", title: "Add your first friend", text: "Send your invite link or add a username.", action: <Button kind="p">Add</Button> }}
      isEmpty={(d) => d.length === 0}
    >
      {(rows) => (
        <div class="tile tw">
          <Table
            fixed
            cols={[{ label: "#", cls: "n" }, { label: "Name", cls: "t k" }, { label: "Rank", min: true }, { label: "XP", cls: "n" }]}
            rows={rows.map((r) => ({
              key: String(r.pos),
              cls: r.you ? "you" : undefined,
              cells: [
                String(r.pos),
                r.you ? (
                  <>
                    {r.name ?? "—"}
                    <Tag word="YOU" />
                  </>
                ) : (
                  r.name ?? "—"
                ),
                r.rank,
                r.xp.toLocaleString("en-US"),
              ],
            }))}
          />
        </div>
      )}
    </DataView>
  );
}

export function DevComponents({ search }: { search: string }) {
  useTitle("Components");
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState(false);
  const [email, setEmail] = useState("");
  const [bad, setBad] = useState("sam@");
  const [area, setArea] = useState("");
  const [sel, setSel] = useState("25");
  const [choice, setChoice] = useState<string | null>("afternoon");
  const [multi, setMulti] = useState<string[]>(["social", "fitness"]);
  const [scale, setScale] = useState<number | null>(7);
  const [xp, setXp] = useState<number | null>(15);
  const [gym, setGym] = useState(3);
  const [len, setLen] = useState("25");
  const [goal, setGoal] = useState("maintain");
  const [units, setUnits] = useState("kg");
  const [board, setBoard] = useState("friends");
  const [chip, setChip] = useState<string | null>("All");
  const [tg1, setTg1] = useState(true);
  const [tg2, setTg2] = useState(false);
  const [adult, setAdult] = useState(false);
  const [note, setNote] = useState("");
  const [left, setLeft] = useState("p1");
  const [right, setRight] = useState("p3");
  const [msgs, setMsgs] = useState<ChatMessage[]>(samples.chat);
  const cal = month();
  const forced = forcedState(search);
  const badges = samples.badges.filter((b) => chip === "All" || !chip || b.cat === chip);
  return (
    <>
      <Header home="/" />
      <main class="dev app">
        <div class="tile pd">
          <p class="mono">Test build only</p>
          <h1 class="h2">Components</h1>
          <p class="muted read">
            Every component of design spec §6 and the §8 amendments. Sample data only. Mock data {isMock() ? "on" : "off"}; state switch {forced ?? "off"}.
          </p>
          <div class="dev-links">
            <a class="chip" href="/dev/components">
              No state
            </a>
            {STATES.map((s) => (
              <a key={s} class={`chip${forced === s ? " on" : ""}`} href={`/dev/components?state=${s}`}>
                ?state={s}
              </a>
            ))}
            <a class="chip" href="/age">
              /age
            </a>
            <a class="chip" href="/terms">
              /terms
            </a>
            <a class="chip" href="/privacy">
              /privacy
            </a>
            <a class="chip" href="/no-such-page">
              404
            </a>
          </div>
        </div>

        <SectionHead title="Data view (?state=)" sub="Follows the ?state= switch, like every data view." />
        <DataViewDemo search={search} />

        <SectionHead title="6.24 State tiles" sub="All six, with §8.6 Offline and the §8.19 limit sentences." />
        <div class="dev-grid3">
          <StateTile kind="loading" />
          <StateTile kind="empty" empty={{ label: "No workouts yet", title: "Log your first set.", text: "Your sets, volume and bests show here.", action: <Button kind="p">Start a workout</Button> }} />
          <StateTile kind="error" onRetry={() => setNote("Try again pressed.")} />
          <StateTile kind="limit" limit={{ metric: "scan", limit: 10 }} />
          <StateTile kind="coach" onRetry={() => setNote("Try again pressed.")} />
          <StateTile kind="offline" onRetry={() => setNote("Try again pressed.")} />
        </div>
        <div class="dev-grid3">
          {Object.keys(LIMIT_SENTENCE).map((m) => (
            <StateTile key={m} kind="limit" limit={{ metric: m, limit: m === "chat" ? 60 : m === "plan_regen" ? 1 : 5 }} />
          ))}
        </div>

        <SectionHead title="6.2 to 6.5 App shell" sub="Header, segmented nav, menu sheet and bottom bar." />
        <div class="dev-stack">
          <Mono>Marketing header, menu closed</Mono>
          <Header demo home="/" nav={siteNav(false)} navLabel="Sections" menu action={<Button kind="p" href="/start">Take the quiz</Button>} />
          <Mono>Marketing header, menu open (the sheet drawn in place)</Mono>
          <Header demo menuOpen home="/" nav={siteNav(false)} navLabel="Sections" menu action={<Button kind="p" href="/start">Take the quiz</Button>} />
          <Mono>App header, Today current</Mono>
          <Header demo home="/app" nav={APP_NAV} current="/app" action={<Button kind="p" href="/app/train/live">Start workout</Button>} />
          <Mono>App header, Coach current</Mono>
          <Header demo home="/app" nav={APP_NAV} current="/app/coach" action={<Button kind="p" href="/app/coach/physique">Scan</Button>} />
          <Mono>Quiz header</Mono>
          <Header demo home="/" action={<Button kind="q" href="/">Save and leave</Button>} />
          <Mono>Live workout header</Mono>
          <Header demo home="/app" action={<Button kind="s">Finish</Button>} />
          <Mono>Bottom bar (phones), Train current</Mono>
          <BottomBar demo current="/app/train" />
        </div>

        <SectionHead title="6.6 Buttons" sub="Primary, Secondary, Quiet; disabled; busy." />
        <div class="tile pd dev-row">
          <Button kind="p">Mark done</Button>
          <Button kind="s">Take a break</Button>
          <Button kind="q">Skip today</Button>
          <Button kind="p" disabled>
            Next
          </Button>
          <Button kind="s" disabled>
            Move up
          </Button>
          <Button kind="p" busy="Saving">
            Save my plan
          </Button>
          <Button kind="s" busy="Waiting">
            Scan
          </Button>
          <Button kind="p" busy="Checking">
            Scan outfit
          </Button>
          <Button kind="s" href="#icons">
            A link button
          </Button>
        </div>

        <SectionHead title="6.7 to 6.9 Labels, numbers, facts" />
        <div class="row split">
          <div class="tile pd dev-stack">
            <Mono>Wed 23 Sep · Day 23 of 66</Mono>
            <BigNumber label="Confidence score" value={71} delta={4} />
            <BigNumber label="Confidence score, a drop" value={64} delta={-3} />
            <BigNumber label="No score yet (null)" value={null} delta={null} />
          </div>
          <div class="tile pd dev-stack">
            <BigNumber label="Stat size" value="12,480" size="stat" unit="kg" />
            <KeyValues items={sampleWeek().kv} />
          </div>
        </div>
        <Facts>
          {marketing.facts.map((f) => (
            <Fact key={f.caption} value={f.value} caption={f.caption} />
          ))}
        </Facts>

        <SectionHead title="6.10 Pillars" sub="§8.15: always Fitness, Mindset, Social, Looks; highest green, ties the first." />
        <div class="dev-grid3">
          <div class="tile pd">
            <Mono>From the look file</Mono>
            <div class="dev-gap">
              <Pillars bars={marketing.bars} />
            </div>
          </div>
          <div class="tile pd">
            <Mono>Tie at the top, looks null</Mono>
            <div class="dev-gap">
              <Pillars bars={{ fitness: 60, mindset: 72, social: 72, looks: null }} />
            </div>
          </div>
          <div class="tile pd">
            <Mono>No confidence row yet</Mono>
            <div class="dev-gap">
              <Pillars bars={null} />
            </div>
          </div>
        </div>

        <SectionHead title="6.11 XP line" />
        <XpLine rank="Silver" xp="2,340 XP" pct={56} next="660 to Gold" />

        <SectionHead title="6.12 to 6.15 Table, status, summary, tag" sub="Tap a row: the box, the title, the status and the strip change." />
        <div class="row split">
          <TaskTable />
          <div class="tile tw">
            <Table
              cols={[{ label: "Word" }, { label: "Status" }]}
              rows={(["Done", "Open", "Skipped", "Now", "Locked", "Best", "Won", "Lost", "Left early"] as StatusWord[]).map((w) => ({
                key: w,
                cells: [w, <Status word={w} />],
              }))}
            />
            <div class="dev-pad">
              <Tag word="YOU" />
              <Tag word="NEW" />
              <Tag word="TODAY" />
              <Tag word="BEST" />
            </div>
          </div>
        </div>
        <div class="tile tw">
          <Table
            cols={[{ label: "Quest", cls: "t" }, { label: "Progress" }, { label: "XP", cls: "n", min: true }, { label: "Status" }]}
            rows={samples.quests.map((q) => ({
              key: q.title,
              cls: q.done >= q.target ? "done" : undefined,
              cells: [
                q.title,
                <span class="dev-prog">
                  <span class="bar">
                    <i style={{ width: `${(q.done / q.target) * 100}%` }} />
                  </span>
                  <span class="data">
                    {q.done} of {q.target}
                  </span>
                </span>,
                String(q.xp),
                { v: q.done >= q.target ? "Done" : "Open", cls: statusClass(q.done >= q.target ? "Done" : "Open") },
              ],
            }))}
          />
        </div>

        <SectionHead title="6.16 Charts" sub="Week bars, 12-week bars, a line, the macro split, bars by category." />
        <div class="row split">
          <div class="tile chart">
            <p class="mono">This week, completion</p>
            <WeekBars values={sampleWeek().values} labels={sampleWeek().labels} current={sampleWeek().today} ariaLabel={sampleWeek().aria} />
          </div>
          <div class="tile chart">
            <p class="mono">XP per week, 12 weeks</p>
            <WeekBars
              values={samples.xpWeeks}
              labels={samples.xpWeeks.map((_, i) => String(i + 1))}
              current={11}
              max={Math.max(...samples.xpWeeks)}
              ariaLabel={`XP per week: ${samples.xpWeeks.join(", ")}`}
            />
          </div>
        </div>
        <div class="row split">
          <div class="tile chart">
            <p class="mono">Confidence score, 12 weeks</p>
            <LineChart values={samples.scoreWeeks} ends={["6 Jul", "21 Sep"]} min={40} max={80} ariaLabel={`Score by week: ${samples.scoreWeeks.join(", ")}`} />
          </div>
          <div class="tile pd dev-stack">
            <Mono>Macro split</Mono>
            <MacroSplit protein={32} carbs={58} fat={18} />
            <Mono>Volume by muscle (sets)</Mono>
            <Bars rows={samples.muscles} max={Math.max(...samples.muscles.map((x) => x.value))} label="Sets by muscle" />
          </div>
        </div>

        <SectionHead title="6.17 and 6.18 Checkbox and inputs" />
        <div class="row split">
          <div class="tile pd dev-stack">
            <Checkbox checked={adult} onChange={setAdult} label="I agree to the terms." id="dev-18" />
            <Field label="Email" id="dev-email" help="We send a sign-in link. No password needed.">
              <Input id="dev-email" type="email" value={email} onValue={setEmail} placeholder="you@example.com" autoComplete="email" />
            </Field>
            <Field label="Email (with an error)" id="dev-bad" error="Enter a valid email address.">
              <Input id="dev-bad" type="email" value={bad} onValue={setBad} invalid />
            </Field>
          </div>
          <div class="tile pd dev-stack">
            <Field label="What's in your kitchen?" id="dev-area">
              <Textarea id="dev-area" value={area} onValue={setArea} placeholder="Eggs, spinach, rice" />
            </Field>
            <Field label="Session length" id="dev-sel">
              <Select
                id="dev-sel"
                value={sel}
                onValue={setSel}
                options={[
                  { value: "25", label: "25 min" },
                  { value: "50", label: "50 min" },
                  { value: "90", label: "90 min" },
                ]}
              />
            </Field>
          </div>
        </div>

        <SectionHead title="6.19 Choices, scales, stepper, strips" />
        <div class="row split">
          <div class="dev-stack">
            <Mono>Pick one</Mono>
            <ChoiceTiles
              label="Slot"
              cols={3}
              value={choice}
              onChange={setChoice}
              options={[
                { value: "morning", label: "Morning" },
                { value: "afternoon", label: "Afternoon" },
                { value: "evening", label: "Evening" },
              ]}
            />
            <Mono>Goals · Pick any</Mono>
            <ChoiceTiles
              label="Goals"
              multi
              value={multi}
              onChange={(v) => setMulti((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]))}
              options={[
                { value: "social", label: "Social confidence" },
                { value: "fitness", label: "Fitness" },
                { value: "mindset", label: "Mindset" },
                { value: "looks", label: "Looks" },
              ]}
            />
          </div>
          <div class="tile pd dev-stack">
            <Mono>1 to 10</Mono>
            <Scale value={scale} onChange={setScale} ends={["Not at all", "Fully"]} label="How confident do you feel" />
            <Mono>XP, 10 to 50 in steps of 5</Mono>
            <Scale min={10} max={50} step={5} value={xp} onChange={setXp} label="XP" />
            <Mono>Gym days</Mono>
            <Stepper value={gym} min={0} max={7} onChange={setGym} label="Gym days" />
            <Strip label="Session length" value={len} onChange={setLen} options={[{ value: "25", label: "25 min" }, { value: "50", label: "50 min" }, { value: "90", label: "90 min" }]} />
            <Strip label="Goal" value={goal} onChange={setGoal} options={[{ value: "cut", label: "Lose" }, { value: "maintain", label: "Keep" }, { value: "bulk", label: "Gain" }]} />
            <Strip label="Units" value={units} onChange={setUnits} options={[{ value: "kg", label: "KG" }, { value: "lb", label: "LB" }]} />
            <Strip label="Leaderboard" value={board} onChange={setBoard} options={[{ value: "friends", label: "Friends" }, { value: "top", label: "Top 100" }]} />
          </div>
        </div>

        <SectionHead title="6.20 Dialog and sheet" sub="Opens over the page; Escape, the scrim or Close shut it." />
        <div class="tile pd dev-row">
          <Button kind="s" onClick={() => setSheet(true)}>
            Open the task sheet
          </Button>
          <Button kind="s" onClick={() => setConfirm(true)}>
            Open a confirm dialog
          </Button>
          <Button kind="s" onClick={() => setTyped(true)}>
            Open the account delete dialog
          </Button>
        </div>
        <div class="row split">
          <Sheet
            open
            inline
            onClose={() => undefined}
            label="Afternoon · 5 min · 15 XP"
            title="Firm greeting"
            actions={
              <>
                <Button kind="q">Skip today</Button>
                <Button kind="p">Mark done</Button>
              </>
            }
          >
            <Mono>Why it matters</Mono>
            <p class="muted">A steady hello sets how the rest of the talk goes. It takes five seconds and gets easier every time.</p>
          </Sheet>
          <ConfirmDialog inline open title="Delete this photo" sentence="The photo is removed for good." onCancel={() => undefined} onConfirm={() => undefined} />
        </div>
        <Sheet
          open={sheet}
          onClose={() => setSheet(false)}
          label="Afternoon · 5 min · 15 XP"
          title="Firm greeting"
          actions={
            <>
              <Button kind="q" onClick={() => setSheet(false)}>
                Skip today
              </Button>
              <Button kind="p" onClick={() => setSheet(false)}>
                Mark done
              </Button>
            </>
          }
        >
          <Mono>Why it matters</Mono>
          <p class="muted">A steady hello sets how the rest of the talk goes. It takes five seconds and gets easier every time.</p>
          <Field label="Notes" id="dev-sheet-notes">
            <Textarea id="dev-sheet-notes" value={area} onValue={setArea} />
          </Field>
        </Sheet>
        <ConfirmDialog open={confirm} title="Delete this photo" sentence="The photo is removed for good." onCancel={() => setConfirm(false)} onConfirm={() => setConfirm(false)} />
        <ConfirmDialog open={typed} typed title="Delete my account" sentence="Every row and every photo is deleted at once." onCancel={() => setTyped(false)} onConfirm={() => setTyped(false)} />

        <SectionHead title="6.21 to 6.23 Chips, toggle, note line" />
        <div class="row split">
          <div class="tile pd dev-stack">
            <Chips label="Suggested questions" items={samples.chatChips.slice(0, 4)} onPick={(c) => setNote(`Picked: ${c}.`)} />
            <Note text={note} />
            <Note text="Saved." />
            <Note text="OFFLINE. SHOWING WHAT LOADED LAST." />
          </div>
          <div class="tile pd dev-stack">
            <Toggle label="Save to my progress" checked={tg2} onChange={setTg2} />
            <Toggle label="Streak at risk" checked={tg1} onChange={setTg1} />
          </div>
        </div>

        <SectionHead title="6.25 and 6.26 Upload and result" sub="§8.3: the save toggle sits above the Scan button." />
        <div class="row split">
          <div class="tile pd dev-stack">
            <h2 class="h2">Physique scan</h2>
            <div class="dev-halves">
              <Upload id="dev-front" label="Front photo" onPick={() => undefined} />
              <Upload id="dev-side" label="Side photo" onPick={() => undefined} />
            </div>
            <Toggle label="Save to my progress" checked={tg2} onChange={setTg2} />
            <div>
              <Button kind="p">Scan</Button>
            </div>
          </div>
          <div class="tile tw">
            <Table cols={[{ label: "What you get", cls: "t" }]} rows={[{ cells: ["A score out of 10"] }, { cells: ["A body-fat range"] }, { cells: ["Strengths and priorities"] }, { cells: ["A 4-week focus"] }]} />
            <p class="dev-pad rb-note">NOT MEDICAL ADVICE. AI GUESS.</p>
          </div>
        </div>
        <ResultBlock
          label="Physique"
          score={samples.physique.overall}
          unit="/ 10"
          photoKept={false}
          extra={
            <div>
              <Mono>Body fat</Mono>
              <p class="stat-s">{samples.physique.bodyFat}</p>
            </div>
          }
          side={<Table cols={[{ label: "Strengths", cls: "t" }]} rows={samples.physique.strengths.map((s) => ({ cells: [s] }))} />}
        >
          <div class="row split">
            <div class="tile tw">
              <Table cols={[{ label: "#", cls: "n" }, { label: "Priorities", cls: "t" }]} rows={samples.physique.priorities.map((s, i) => ({ cells: [String(i + 1), s] }))} />
            </div>
            <div class="tile pd">
              <Mono>4-week focus</Mono>
              <p class="dev-gap">{samples.physique.focus}</p>
            </div>
          </div>
        </ResultBlock>

        <SectionHead title="6.27 and 6.28 Timer and breathing" />
        <div class="row split">
          <div class="tile pd dev-stack">
            <Timer label="Focus · 25 min" seconds={14 * 60 + 12} progress={43} />
            <Timer label="Focus · 25 min" seconds={9 * 60 + 5} progress={64} paused />
          </div>
          <BreathingDemo />
        </div>

        <SectionHead title="6.29 and 6.30 Rank marks and badges" sub="§8.12 filters: All, Fitness, Social, Appearance." />
        <div class="tile pd dev-row">
          <RankMark level={3} size={88} state="current" />
          <RankMark level={3} size={56} state="current" name="Silver" motto="Habits daily" />
          <RankMark level={2} size={56} name="Bronze" motto="Showing up" />
          <RankMark level={4} size={56} state="locked" name="Gold" motto="Weeks of work" />
          <RankMark level={1} size={28} />
          <RankMark level={3} size={28} state="current" />
          <RankMark level={5} size={28} state="locked" />
        </div>
        <Chips label="Badge filter" filter items={["All", "Fitness", "Social", "Appearance"]} selected={chip} onPick={setChip} />
        <BadgeGrid badges={badges} />

        <SectionHead title="6.31 Calendar" sub="§8.23: active, frozen (21), today (23), no activity (9, 10), future." />
        <div class="row split">
          <KeyValues
            items={[
              { label: "Current streak", value: "23 days" },
              { label: "Longest", value: "23 days" },
              { label: "Freeze this week", value: "1 left" },
            ]}
          />
          <Calendar month={cal.month} days={cal.days} today={cal.today} frozenKey nextDisabled />
        </div>

        <SectionHead title="6.32 Chat" />
        <div class="row split">
          <div class="dev-chat">
            <Chat
              messages={msgs}
              onSend={(t) => setMsgs((m) => [...m, { id: `u${m.length}`, role: "user", text: t }])}
            />
          </div>
          <div class="dev-chat">
            <Chat messages={[]} suggestions={samples.chatChips} onSend={() => undefined} empty={<SectionHead title="Ask the coach" />} />
          </div>
        </div>
        <div class="dev-chat short">
          <Chat messages={samples.chat.slice(0, 2)} onSend={() => undefined} blocked={<StateTile kind="limit" limit={{ metric: "chat", limit: 60 }} />} />
        </div>

        <SectionHead title="6.33 Photo compare" />
        <PhotoCompare
          photos={[
            { id: "p1", date: "2026-08-01", label: "Sat 1 Aug", url: null },
            { id: "p2", date: "2026-08-29", label: "Sat 29 Aug", url: null },
            { id: "p3", date: "2026-09-21", label: "Mon 21 Sep", url: null },
          ]}
          left={left}
          right={right}
          onPick={(s, id) => (s === "left" ? setLeft(id) : setRight(id))}
          onDelete={() => setConfirm(true)}
        />

        <SectionHead title="Icons" id="icons" sub="The only six: tick, close, play, pause, camera, mic." />
        <div class="tile pd dev-row dev-icons">
          <Tick size={24} />
          <Close size={24} />
          <Play size={24} />
          <Pause size={24} />
          <Camera size={24} />
          <Mic size={24} />
        </div>
      </main>
      <BottomBar current="/app" />
    </>
  );
}
