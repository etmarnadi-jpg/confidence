// 10.4 Today `/app`. Header nav current: TODAY; header primary "Start workout".
// 1. Top row 7fr 5fr: left tile "WED 23 SEP · DAY 23 OF 66", H2 "Today's plan", the
//    program line "FOUNDATION FITNESS · 45% TODAY", the focus line "FOCUS · SOCIAL
//    CONFIDENCE · 85%" (§8.32, hidden when the plan has none), Quiet "Stats" and "Ranks"; right
//    tile the big number block (confidence score, change vs last week) and the four
//    pillar bars (§8.15). A user with no confidence row shows "—" and empty bars.
// 2. Plan row 7fr 5fr: the task table with checkboxes (6.17), Morning / Afternoon /
//    Evening groups, Task | Min | XP | Status, the summary strip, Quiet "Add a task".
//    The tick box completes a task; tapping the row or its title opens the task sheet
//    (10.5), or for a breathing task the breathing screen with that task (10.12) (R2-7).
//    On a phone the tasks come before the score card (R2-6).
//    Right: this week's completion bars and key-values Streak, XP this week,
//    Workouts, Focus kept (R2 week_totals).
// 3. Quests: "This week's quests" / "<n> goals. 150 XP each." (§8.29), a table
//    Quest | Progress | XP | Status with an inline 8px bar and "2 of 3".
// 4. The XP line (6.11) as the last tile.
// Calendar K (CALENDAR-SPEC-2026-09-26): the day row (components/DayRow) sits at the top of
// the task tile. Today is picked on open and is the live list above (tick, untick, skip,
// the sheet). Another day is look only (components/DayTable, from GET /api/plan/day): a past
// day is the record (done, skipped, missed, XP earned), a future day only planned. Prev and
// Next move the row a whole week (the same weekday is picked); Today goes back. Days load
// once per visit; offline, a day not loaded yet says "Needs a connection".
import { useEffect, useRef, useState } from "preact/hooks";
import { failureOf } from "../api";
import { BigNumber } from "../components/BigNumber";
import { Button } from "../components/Button";
import { TickBox } from "../components/Checkbox";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { Pillars } from "../components/Pillars";
import { SectionHead } from "../components/SectionHead";
import { Sk, StateTile } from "../components/StateTile";
import { statusClass, type StatusWord } from "../components/Status";
import { SummaryStrip } from "../components/SummaryStrip";
import { Table, type Group } from "../components/Table";
import { WeekBars } from "../components/WeekBars";
import { XpLine } from "../components/XpLine";
import { completeTask, donePct, loadToday, skipTask, uncompleteTask, type TodayData } from "../data/today";
import { loadDay } from "../data/day";
import type { CompleteResult, PlanDay, PlanToday, Slot, Task } from "../data/types";
import { DayRow, dayTabId } from "../components/DayRow";
import { DayTable } from "../components/DayTable";
import { midDay, shiftWeeks, weekLabel } from "../lib/days";
import { calMove, calPick, calStart, canMove, forgetLoading, joinWeekLine, loadedWeeks, msToMidnight, otherDayView, rowCells, type Cal } from "../data/calendar";
import { SLOTS } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { play } from "../lib/sound";
import { num } from "../text";
import { PlanSheet } from "./PlanSheet";
import { QuestProgress, QuestSheet, type QuestMode } from "./QuestSheet";
import { TaskSheet, type SheetMode } from "./TaskSheet";
import "../components/WeekBars.css";
import "./Marketing.css";
import { focusLine } from "../lib/focus";
import "./Today.css";

const SLOT_NAME: Record<Slot, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };
const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-23" → "Wed 23 Sep". */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DOW[dow]} ${d} ${MON[m - 1]}`;
}

/** 170 → "2h 50m"; 45 → "45m"; 0 → "0m". */
export function hoursMinutes(total: number): string {
  const t = Math.max(0, Math.round(total));
  const h = Math.floor(t / 60);
  const m = t % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** "Level 04. Gold." (design spec §7). */
export function levelNote(level: number, name: string): string {
  return `Level ${String(level).padStart(2, "0")}. ${name}.`;
}

function allTasks(p: PlanToday): Task[] {
  return SLOTS.flatMap((s) => p.slots[s] ?? []);
}

/** Recomputes today's completion and today's week bar after a task changes. */
function withTask(d: TodayData, t: Task): TodayData {
  const slots = { ...d.plan.slots };
  for (const s of SLOTS) slots[s] = (slots[s] ?? []).map((x) => (x.id === t.id ? { ...x, ...t } : x));
  const plan = { ...d.plan, slots };
  const pct = donePct(allTasks(plan));
  plan.completion_pct = pct;
  plan.week = plan.week.map((w) => (w.date === plan.date ? { ...w, done_pct: pct } : w));
  return { ...d, plan };
}

function withComplete(d: TodayData, r: CompleteResult): TodayData {
  const next = withTask(d, r.task);
  next.plan = {
    ...next.plan,
    rank: r.rank,
    streak: r.streak,
    week_totals: { ...next.plan.week_totals, streak_days: r.streak, xp_this_week: next.plan.week_totals.xp_this_week + r.xp_awarded },
  };
  next.xp = { ...next.xp, total: r.xp_total, level: r.rank.level, rank_name: r.rank.rank_name, motto: r.rank.motto, next_rank: r.rank.next_rank, xp_to_next: r.rank.xp_to_next, pct: r.rank.pct };
  const adv = new Map(r.quests_advanced.map((q) => [q.key, q]));
  next.quests = {
    ...next.quests,
    items: next.quests.items.map((q) => {
      const a = adv.get(q.key);
      return a ? { ...q, progress: a.progress, completed_at: a.completed ? q.completed_at ?? new Date().toISOString() : q.completed_at } : q;
    }),
  };
  return next;
}

/** A new user's Today (`?state=empty`): no tasks, no score yet, Rookie at 0 XP. */
function emptyToday(): TodayData {
  const today = new Date();
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const dow = (today.getDay() + 6) % 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - dow);
  const week = Array.from({ length: 7 }, (_, i) => {
    const x = new Date(monday);
    x.setDate(monday.getDate() + i);
    return { date: iso(x), done_pct: 0 };
  });
  return {
    plan: {
      date: iso(today),
      week_start: week[0]!.date,
      plan_id: "",
      source: "program",
      focus_label: null,
      focus_pct: null,
      completion_pct: 0,
      week,
      slots: { morning: [], afternoon: [], evening: [] },
      program: null,
      rank: { level: 1, rank_name: "Rookie", motto: "First steps", xp_total: 0, next_rank: "Bronze", xp_to_next: 500, pct: 0 },
      streak: 0,
      confidence: { score: null, delta_vs_last_week: null, bars: null },
      week_totals: { streak_days: 0, xp_this_week: 0, workouts_done: 0, workouts_goal: 3, focus_minutes: 0 },
    },
    quests: { week_start: week[0]!.date, items: [], max_active: 6 },
    xp: { total: 0, level: 1, rank_name: "Rookie", motto: "First steps", next_rank: "Bronze", xp_to_next: 500, pct: 0, ranks: [] },
  };
}

const skeleton = (
  <div class="sk-set">
    <Sk w="220px" h={12} />
    <Sk w="45%" h={44} />
    <Sk w="180px" h={12} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Today({ search }: { search: string }) {
  useTitle("Today");
  const { view, retry } = useData<TodayData>("today", (signal) => loadToday(signal), search, { zone: true });
  const online = useOnline();
  const [d, setD] = useState<TodayData | null>(null);
  useEffect(() => {
    if (view.status === "ready") setD(view.data);
    else if (view.status !== "loading") setD(null);
  }, [view]);
  return (
    <AppShell
      area="/app"
      action={
        <Button kind="p" href="/app/train/live?next=1">
          Start workout
        </Button>
      }
      note={d && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      {d && view.status === "ready" ? (
        <TodayView d={d} setD={setD} />
      ) : (
        <DataView view={view} retry={retry} skeleton={skeleton} emptyData={emptyToday()}>
          {(data) => <TodayView d={data} setD={() => undefined} />}
        </DataView>
      )}
    </AppShell>
  );
}

type Open = { mode: SheetMode; id: string | null } | null;

function TodayView({ d, setD }: { d: TodayData; setD: (u: TodayData | ((x: TodayData | null) => TodayData | null)) => void }) {
  const p = d.plan;
  const [open, setOpen] = useState<Open>(null);
  const [questOpen, setQuestOpen] = useState<QuestMode | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [note, setNote] = useState("");
  // R2-2: a failed tick's message sits next to its task; the new-day word sits above the list.
  const [rowNote, setRowNote] = useState<{ id: string; text: string } | null>(null);
  const [dayNote, setDayNote] = useState("");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const tasks = allTasks(p);
  const cal = useCalendar(p, tasks);
  const shown = useRef(p.date);
  shown.current = p.date;

  const refresh = async () => {
    try {
      const fresh = await loadToday(new AbortController().signal);
      setD(fresh);
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "note") setNote(ui.text);
    }
  };

  const failText = (e: unknown): string => {
    const ui = failureOf(e);
    if (ui.kind === "note" || ui.kind === "fields") return ui.text;
    if (ui.kind === "offline") return "OFFLINE. SHOWING WHAT LOADED LAST.";
    return (ui.kind === "error" && ui.text) || "That did not load. Your data is safe.";
  };
  const fail = (e: unknown) => setNote(failText(e));

  /**
   * R2-2: Today left open past midnight moves to the new day by itself. Asks for today again
   * and, when the server's day has moved on, shows the new day with a word that the old one
   * is closed. Quiet on any failure (the page stays as it is).
   */
  const checkDay = async () => {
    const was = shown.current;
    try {
      const fresh = await loadToday(new AbortController().signal);
      if (fresh.plan.date !== shown.current && shown.current === was) {
        setRowNote(null);
        setNote("");
        setDayNote(`A new day. ${dayLabel(was)} is closed; here is today.`);
        setD(fresh);
      }
    } catch {
      /* stays on what is shown */
    }
  };
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5000) return;
      last = Date.now();
      void checkDay();
    };
    const timer = setTimeout(() => void checkDay(), msToMidnight(new Date()));
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [p.date]);

  const mark = (id: string, on: boolean) =>
    setBusy((b) => {
      const n = new Set(b);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  /** Mark done (the tick box or the sheet). Resolves true when it saved. */
  const complete = async (t: Task, journal = ""): Promise<boolean> => {
    mark(t.id, true);
    setNote("");
    setRowNote(null);
    setD((cur) => (cur ? withTask(cur, { ...t, status: "done" }) : cur));
    try {
      const r = await completeTask(t, journal);
      setD((cur) => (cur ? withComplete(cur, r) : cur));
      // A short tone unless muted (6.17); the level-up tone instead on a level-up (§7).
      play(r.level_up ? "level" : "done");
      if (r.level_up) setNote(levelNote(r.rank.level, r.rank.rank_name));
      return true;
    } catch (e) {
      // BH-24: only this task goes back; another tick that saved meanwhile stays.
      setD((cur) => (cur ? withTask(cur, t) : cur));
      // R2-2: the message next to the task; a day that is over moves Today to the new day.
      setRowNote({ id: t.id, text: failText(e) });
      void checkDay();
      return false;
    } finally {
      mark(t.id, false);
    }
  };

  const undo = async (t: Task) => {
    mark(t.id, true);
    setNote("");
    setRowNote(null);
    setD((cur) => (cur ? withTask(cur, { ...t, status: "todo" }) : cur));
    try {
      const r = await uncompleteTask(t);
      setD((cur) => (cur ? withTask(cur, r.task) : cur));
      // R2-7: the untick took back the XP its tick paid: the XP, quests and streak load again.
      await refresh();
    } catch (e) {
      setD((cur) => (cur ? withTask(cur, t) : cur));
      setRowNote({ id: t.id, text: failText(e) });
      void checkDay();
    } finally {
      mark(t.id, false);
    }
  };

  const skip = async (t: Task): Promise<boolean> => {
    setNote("");
    try {
      const r = await skipTask(t);
      setD((cur) => (cur ? withTask(cur, r.task) : cur));
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const toggle = (t: Task) => {
    if (busy.has(t.id)) return;
    if (t.status === "done") void undo(t);
    else void complete(t);
  };

  /** Opens a task: its sheet, or the breathing screen for an open breathing task (10.12). */
  const show = (t: Task) => {
    if (t.kind === "breathing" && t.status !== "done") navigate(`/app/breathe?task=${encodeURIComponent(t.id)}`);
    else setOpen({ mode: "view", id: t.id });
  };

  // R2-7 (27 Sep 2026): tapping a row opens the task; only the tick box ticks.
  const groups: Group[] = SLOTS.filter((s) => (p.slots[s] ?? []).length).map((s) => ({
    label: SLOT_NAME[s],
    rows: (p.slots[s] ?? []).map((t) => {
      const word: StatusWord = t.status === "done" ? "Done" : t.status === "skipped" ? "Skipped" : "Open";
      const said = rowNote?.id === t.id ? rowNote.text : "";
      return {
        key: t.id,
        cls: t.status === "done" ? "done" : undefined,
        onClick: () => show(t),
        label: `${t.title}, ${word}. Open the task`,
        cells: [
          { v: <TickBox on={t.status === "done"} busy={busy.has(t.id)} label={`Done: ${t.title}`} onToggle={() => toggle(t)} />, cls: "cbx" },
          <>
            <button
              type="button"
              class="tt"
              onClick={(e) => {
                e.stopPropagation();
                show(t);
              }}
              onKeyDown={(e) => e.stopPropagation()}
            >
              {t.title}
            </button>
            {said && (
              <span class="td-rownote" role="alert">
                {said}
              </span>
            )}
          </>,
          String(t.minutes),
          String(t.xp),
          { v: word, cls: statusClass(word) },
        ],
      };
    }),
  }));

  const doneTasks = tasks.filter((t) => t.status === "done");
  const xpDone = doneTasks.reduce((s, t) => s + t.xp, 0);
  const xpAll = tasks.reduce((s, t) => s + t.xp, 0);
  const todayIdx = Math.max(0, p.week.findIndex((w) => w.date === p.date));
  const weekVals = p.week.map((w, i) => (i <= todayIdx ? w.done_pct : null));
  const aria = `Completion by day: ${p.week
    .slice(0, todayIdx + 1)
    .map((w, i) => `${DAY[i]} ${w.done_pct} percent`)
    .join(", ")} so far`;
  const wt = p.week_totals;
  const prog = p.program;
  const conf = p.confidence;
  const focus = focusLine(p.focus_label, p.focus_pct);
  const openTask = open?.id ? tasks.find((t) => t.id === open.id) ?? null : null;
  const siblings = openTask ? [...(p.slots[openTask.slot] ?? [])].sort((a, b) => a.position - b.position) : [];
  const x = d.xp;

  return (
    <>
      <section class="row split td-lead">
        <div class="tile pd td-top">
          <p class="mono">
            {dayLabel(p.date)}
            {prog ? ` · Day ${prog.day} of ${prog.days}` : ""}
          </p>
          <h1 class="h2">Today's plan</h1>
          <p class="mono">
            {prog ? `${prog.program.name} · ` : ""}
            {p.completion_pct}% today
          </p>
          {focus && <p class="mono td-focus">{focus}</p>}
          <div class="td-links">
            <Button kind="q" href="/app/stats">
              Stats
            </Button>
            <Button kind="q" href="/app/ranks">
              Ranks
            </Button>
            <Button kind="q" onClick={() => setPlanOpen(true)}>
              New plan
            </Button>
          </div>
        </div>
        <div class="tile td-score">
          <BigNumber label="Confidence score" value={conf.score} delta={conf.delta_vs_last_week} />
          <Pillars bars={conf.bars} />
        </div>
      </section>

      <section class="row today td-lead" aria-label="Today's tasks">
        <div class="tile tw td-plan">
          <DayRow {...cal.row} panelId="td-day" />
          <div id="td-day" role="tabpanel" aria-labelledby={dayTabId(cal.picked)}>
            {cal.picked === p.date ? (
              <>
                {dayNote && (
                  <p class="td-daynote" role="status">
                    {dayNote}
                  </p>
                )}
                {tasks.length ? (
                  <Table
                    caption="Today's tasks"
                    cols={[{ label: "Done", hide: true }, { label: "Task", cls: "t" }, { label: "Min", cls: "n", min: true }, { label: "XP", cls: "n" }, { label: "Status" }]}
                    groups={groups}
                  />
                ) : (
                  <div class="td-empty">
                    <p class="mono">Today</p>
                    <p class="h2">No tasks yet</p>
                    <p class="muted">Add a task to start the day.</p>
                  </div>
                )}
                <SummaryStrip left={`${doneTasks.length} of ${tasks.length} done · ${p.completion_pct}%`} right={`${num(xpDone)} / ${num(xpAll)} XP`} />
                <div class="td-add">
                  <Button kind="q" onClick={() => setOpen({ mode: "new", id: null })}>
                    Add a task
                  </Button>
                  <Note text={note} />
                </div>
              </>
            ) : (
              <OtherDay date={cal.picked} state={cal.day} retry={cal.retry} />
            )}
          </div>
        </div>
        <div class="week">
          <div class="tile chart">
            <p class="mono">This week, completion</p>
            <WeekBars values={weekVals} labels={["M", "T", "W", "T", "F", "S", "S"]} current={todayIdx} ariaLabel={aria} />
          </div>
          <KeyValues
            items={[
              { label: "Streak", value: `${wt.streak_days} ${wt.streak_days === 1 ? "day" : "days"}` },
              { label: "XP this week", value: num(wt.xp_this_week) },
              // R1-19: this is the person's own goal (quiz, gym days); a workouts quest below may ask for a different number.
              { label: "Workout goal", value: `${wt.workouts_done} of ${wt.workouts_goal}` },
              { label: "Focus kept", value: hoursMinutes(wt.focus_minutes) },
            ]}
          />
        </div>
      </section>

      <section class="td-quests" aria-labelledby="quests-h">
        <SectionHead
          id="quests-h"
          title="This week's quests"
          sub={
            // R2-3: a join week's quests are sized to the days left in it (the server scales them).
            joinWeekLine(p.joined_on, p.week_start) && d.quests.week_start === p.week_start
              ? `${d.quests.items.length} goals, sized to the days left since you joined. 150 XP each.`
              : `${d.quests.items.length} goals. 150 XP each.`
          }
        />
        <div class="tile tw">
          {d.quests.items.length > 0 && (
            <Table
              caption="This week's quests"
              cols={[{ label: "Quest", cls: "t" }, { label: "Progress" }, { label: "XP", cls: "n", min: true }, { label: "Status" }]}
              rows={d.quests.items.map((q) => {
                const done = !!q.completed_at;
                const word: StatusWord = done ? "Done" : "Open";
                return {
                  key: q.key,
                  cls: done ? "done" : undefined,
                  onClick: () => setQuestOpen({ mode: "view", key: q.key }),
                  label: `${q.title}, ${Math.min(q.progress, q.target)} of ${q.target}, ${word}`,
                  cells: [q.title, <QuestProgress q={q} />, String(q.xp), { v: word, cls: statusClass(word) }],
                };
              })}
            />
          )}
          {d.quests.items.length < (d.quests.max_active || 6) && (
            <div class="td-add">
              <Button kind="q" onClick={() => setQuestOpen({ mode: "add" })}>
                Add a quest
              </Button>
            </div>
          )}
        </div>
      </section>

      <XpLine class="td-xp" rank={x.rank_name} xp={`${num(x.total)} XP`} pct={x.pct} next={x.next_rank ? `${num(x.xp_to_next)} to ${x.next_rank}` : "—"} />

      {questOpen && (
        <QuestSheet
          open={questOpen}
          quests={d.quests.items}
          onMode={setQuestOpen}
          onClose={() => setQuestOpen(null)}
          onItems={(items) => setD((cur) => (cur ? { ...cur, quests: { ...cur.quests, items } } : cur))}
        />
      )}
      {planOpen && <PlanSheet onClose={() => setPlanOpen(false)} onDone={refresh} />}
      {open && (
        <TaskSheet
          mode={open.mode}
          task={openTask}
          date={p.date}
          siblings={siblings}
          onMode={(m) => setOpen((o) => (o ? { ...o, mode: m } : o))}
          onClose={() => setOpen(null)}
          onDone={complete}
          onSkip={skip}
          onChanged={refresh}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------------ calendar K: the day row

type DayState = { status: "loading" } | { status: "ready"; data: PlanDay } | { status: "failed"; offline: boolean; text?: string };

/**
 * The day row's state on Today (the logic is data/calendar.ts): the picked day and the week
 * on show, and the other days loaded from GET /api/plan/day, kept for the visit (today is
 * always the live list).
 */
function useCalendar(p: PlanToday, tasks: Task[]) {
  const [cal, setCal] = useState<Cal>(() => calStart(p));
  const [days, setDays] = useState<Map<string, DayState>>(() => new Map());
  const [round, setRound] = useState(0);
  // A new day (after midnight, or a new time zone): back to today, forget the other days.
  useEffect(() => {
    setCal(calStart(p));
    setDays(new Map());
  }, [p.date, p.week_start]);

  const picked = cal.picked;
  const put = (date: string, st: DayState) => setDays((m) => new Map(m).set(date, st));
  useEffect(() => {
    if (picked === p.date) return;
    const have = days.get(picked);
    if (have && have.status !== "failed") return;
    const ctl = new AbortController();
    put(picked, { status: "loading" });
    loadDay(picked, ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) put(picked, { status: "ready", data });
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
        const ui = failureOf(e);
        put(picked, { status: "failed", offline: ui.kind === "offline", text: ui.kind === "note" || ui.kind === "fields" || ui.kind === "error" ? ui.text : undefined });
      });
    return () => {
      ctl.abort();
      // R2-1: a day left before its answer came is forgotten, so picking it again loads it.
      setDays((m) => forgetLoading(m, picked));
    };
    // `days` is read, not watched: a day already loading or loaded is not asked for again.
  }, [picked, p.date, round]);

  const ready = [...days.values()].flatMap((st) => (st.status === "ready" ? [st.data] : []));
  const thisWeek = cal.weekStart === p.week_start;
  const nextWeek = cal.weekStart === shiftWeeks(p.week_start, 1);
  const lastWeek = cal.weekStart === shiftWeeks(p.week_start, -1);
  return {
    picked,
    day: days.get(picked) ?? ({ status: "loading" } as DayState),
    retry: () => {
      setDays((m) => {
        const n = new Map(m);
        n.delete(picked);
        return n;
      });
      setRound((r) => r + 1);
    },
    row: {
      days: rowCells(p, tasks, cal.weekStart, loadedWeeks(ready)),
      picked,
      onPick: (date: string) => setCal((c) => calPick(c, date)),
      weekLabel: weekLabel(cal.weekStart),
      weekName: thisWeek ? "This week" : nextWeek ? "Next week" : lastWeek ? "Last week" : undefined,
      onPrev: () => setCal((c) => calMove(c, -1, p.date)),
      onNext: () => setCal((c) => calMove(c, 1, p.date)),
      onToday: () => setCal(calStart(p)),
      prevOff: !canMove(cal, -1, p.date),
      nextOff: !canMove(cal, 1, p.date),
    },
  };
}

/** Another day than today: look only (data/calendar.ts otherDayView). */
function OtherDay({ date, state, retry }: { date: string; state: DayState; retry: () => void }) {
  if (state.status === "loading") {
    return (
      <div class="sk-set dt-empty" aria-busy="true">
        <Sk w="180px" h={12} />
        <Sk w="100%" h={40} />
        <Sk w="100%" h={40} />
        <Sk w="100%" h={40} />
      </div>
    );
  }
  if (state.status === "failed") {
    return (
      <div class="dt-empty">
        <p class="mono">{midDay(date)}</p>
        <p class="h3">{state.offline ? "Needs a connection" : "That did not load"}</p>
        <p class="muted">{state.offline ? "Other days load when you are back online. Today works offline." : state.text || "Your data is safe. Try again."}</p>
        <div>
          <Button kind="q" class="dt-retry" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
  const v = otherDayView(state.data);
  if (v.kind === "empty") {
    return (
      <div class="dt-empty">
        <p class="mono">{midDay(v.date)}</p>
        <p class="h3">{v.head}</p>
        <p class="muted">{v.line}</p>
      </div>
    );
  }
  return <DayTable when={v.when} caption={v.caption} groups={v.groups} />;
}
