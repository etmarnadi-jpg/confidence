// 10.18 Stats `/app/stats` (§8.8). Reached from Today (and You); header as Today's.
// - Top row 7fr 5fr: the confidence score line chart (12 weeks) + key-values Score,
//   Best week (the best completion %), XP total (GET /api/xp), Workouts (12 weeks).
// - Row 1fr 1fr: completion % per week (12 bars, this week green), XP per week.
// - Row 1fr 1fr: workouts and volume per week (GET /api/workouts/stats
//   .weekly_volume), calories per day (30 bars, no target band: no target exists).
// - "Scans": Date | Tool | Score, where Score is `score` "/ 10", else `calories`
//   "kcal" for food, else "—" (§8.8). A row opens that scan.
// Each chart tile: a mono label on top, the latest value as Stat small beside it,
// the chart below.
import type { ComponentChildren } from "preact";
import { Button } from "../components/Button";
import { KeyValues } from "../components/KeyValues";
import { LineChart } from "../components/LineChart";
import { Note } from "../components/Note";
import { Sk } from "../components/StateTile";
import { Table } from "../components/Table";
import { WeekBars } from "../components/WeekBars";
import { loadStats, type StatsData } from "../data/stats";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { formatVolume, unitLabel, volumeOut } from "../units";
import { dayMonth, scoreCell } from "../lib/coach";
import { isoDay, TOOL_NAME } from "./Coach";
import "../components/KeyValues.css";
import "../components/WeekBars.css";
import "../components/LineChart.css";
import "./Stats.css";

const skeleton = (
  <div class="sk-set">
    <Sk w="160px" h={12} />
    <Sk w="30%" h={38} />
    <Sk w="100%" h={140} />
  </div>
);

export function Stats({ search }: { search: string }) {
  useTitle("Stats");
  const { view, retry } = useData<StatsData>("stats", (signal) => loadStats(signal), search);
  const online = useOnline();
  return (
    <AppShell
      area="/app"
      action={
        <Button kind="p" href="/app/train/live?next=1">
          Start workout
        </Button>
      }
      note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      <div class="sh">
        <h1 class="h2">Stats</h1>
        <p>Twelve weeks of what you did, one chart at a time.</p>
      </div>
      <DataView
        view={view}
        retry={retry}
        skeleton={skeleton}
        empty={{
          label: "Stats",
          title: "Nothing to chart yet",
          text: "Tick a few tasks and your weeks fill in here.",
          action: (
            <Button kind="s" href="/app">
              Go to today
            </Button>
          ),
        }}
      >
        {(d) => <StatsView d={d} />}
      </DataView>
    </AppShell>
  );
}

function ChartTile({ label, value, children, ends, id }: { label: string; value: ComponentChildren; children: ComponentChildren; ends?: [string, string]; id: string }) {
  return (
    <section class="tile chart st-chart" aria-labelledby={id}>
      <div class="st-head">
        <p class="mono" id={id}>
          {label}
        </p>
        <p class="stat-s">{value}</p>
      </div>
      {children}
      {ends && (
        <p class="lc-ax" aria-hidden="true">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </p>
      )}
    </section>
  );
}

function StatsView({ d }: { d: StatsData }) {
  const o = d.overview;
  const u = d.units;
  const weeks = o.weeks;
  const n = weeks.length;
  const last = n - 1;
  const weekEnds: [string, string] = n ? [dayMonth(weeks[0]!), dayMonth(weeks[last]!)] : ["", ""];

  // Confidence: one point per week, oldest first; weeks without a row are gaps.
  const byWeek = new Map(o.confidence.map((c) => [c.week_start, c.score]));
  const scores = weeks.map((w) => byWeek.get(w) ?? null);
  const latestScore = [...o.confidence].reverse().find((c) => c.score !== null)?.score ?? null;

  const pcts = o.completion_pct.map((c) => c.pct);
  const realPcts = pcts.filter((p): p is number => p !== null);
  const best = realPcts.length ? Math.max(...realPcts) : null;
  const thisPct = pcts[pcts.length - 1] ?? null;

  const xps = o.xp_per_week.map((x) => x.xp);
  const xpMax = Math.max(1, ...xps);
  const workouts = o.workouts_per_week.reduce((s, w) => s + w.count, 0);
  const thisWorkouts = o.workouts_per_week[o.workouts_per_week.length - 1]?.count ?? 0;

  const vol = d.workouts.weekly_volume.map((w) => volumeOut(w.volume_kg, u));
  const volMax = Math.max(1, ...vol);
  const thisVol = d.workouts.weekly_volume[d.workouts.weekly_volume.length - 1]?.volume_kg ?? 0;

  const cals = o.calories_per_day.map((c) => c.calories);
  const calMax = Math.max(1, ...cals);
  const today = o.calories_per_day[o.calories_per_day.length - 1];
  const calEnds: [string, string] = o.calories_per_day.length ? [dayMonth(o.calories_per_day[0]!.date), dayMonth(o.calories_per_day[o.calories_per_day.length - 1]!.date)] : ["", ""];

  const spokenWeeks = (vals: Array<number | null>, unit: string) =>
    vals.map((v, i) => `week of ${dayMonth(weeks[i] ?? "")} ${v === null ? "no data" : `${num(v)}${unit}`}`).join(", ");

  return (
    <>
      <section class="row split">
        <div class="tile chart st-chart">
          <div class="st-head">
            <p class="mono">Confidence score · 12 weeks</p>
            <p class="stat-s">{latestScore ?? "—"}</p>
          </div>
          <div class="st-line">
            <LineChart values={scores} ends={weekEnds} min={0} max={100} ariaLabel={`Confidence score by week: ${spokenWeeks(scores, "")}`} />
          </div>
        </div>
        <KeyValues
          items={[
            { label: "Score", value: latestScore ?? "—" },
            { label: "Best week", value: best === null ? "—" : `${best}%` },
            { label: "XP total", value: num(d.xp.total) },
            { label: "Workouts", value: num(workouts) },
          ]}
        />
      </section>

      <div class="row halves st-row">
        <ChartTile id="st-comp" label="Completion · per week" value={thisPct === null ? "—" : `${thisPct}%`} ends={weekEnds}>
          <WeekBars values={pcts} labels={[]} current={last} max={100} ariaLabel={`Completion by week: ${spokenWeeks(pcts, " percent")}`} />
        </ChartTile>
        <ChartTile id="st-xp" label="XP · per week" value={num(xps[xps.length - 1] ?? 0)} ends={weekEnds}>
          <WeekBars values={xps} labels={[]} current={last} max={xpMax} ariaLabel={`XP by week: ${spokenWeeks(xps, " XP")}`} />
        </ChartTile>
      </div>

      <div class="row halves st-row">
        <ChartTile
          id="st-vol"
          label={`Workouts and volume · ${unitLabel(u)}`}
          value={
            <>
              {formatVolume(thisVol, u)} <span class="mono">{thisWorkouts === 1 ? "1 workout" : `${thisWorkouts} workouts`}</span>
            </>
          }
          ends={weekEnds}
        >
          <WeekBars
            values={vol}
            labels={[]}
            current={vol.length - 1}
            max={volMax}
            ariaLabel={`Volume by week in ${unitLabel(u)}: ${spokenWeeks(vol, "")}. Workouts: ${o.workouts_per_week.map((w) => w.count).join(", ")}`}
          />
        </ChartTile>
        <ChartTile id="st-cal" label="Calories · per day" value={today ? `${num(today.calories)}` : "—"} ends={calEnds}>
          <WeekBars
            values={cals}
            labels={[]}
            current={cals.length - 1}
            max={calMax}
            ariaLabel={`Calories by day: ${o.calories_per_day.map((c) => `${dayMonth(c.date)} ${num(c.calories)}`).join(", ")}`}
          />
        </ChartTile>
      </div>

      <section aria-labelledby="st-scans-h">
        <div class="sh">
          <h2 id="st-scans-h">Scans</h2>
          <p>Saved ones and the last 30 days.</p>
        </div>
        <div class="tile tw">
          {o.scans.length ? (
            <Table
              caption="Scans"
              cols={[{ label: "Date" }, { label: "Tool", cls: "t" }, { label: "Score", cls: "n" }]}
              rows={o.scans.map((s) => ({
                key: s.id,
                onClick: () => navigate(`/app/coach/${s.kind}?scan=${encodeURIComponent(s.id)}`),
                label: `${TOOL_NAME[s.kind] ?? s.kind}, ${isoDay(s.created_at)}, ${scoreCell(s)}`,
                cells: [isoDay(s.created_at), TOOL_NAME[s.kind] ?? s.kind, scoreCell(s)],
              }))}
            />
          ) : (
            <div class="td-empty">
              <p class="mono">Scans</p>
              <p class="h2">No scans yet</p>
              <p class="muted">Scan results from the coach show here.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
