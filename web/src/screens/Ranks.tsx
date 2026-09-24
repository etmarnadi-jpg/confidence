// 10.6 Ranks `/app/ranks` (a Today-area screen, reached from Today's "Ranks" link).
// - Top row 7fr 5fr: the rank mark (88px), "LEVEL 03", H2 rank name, the muted motto;
//   right: the big number block "Current XP" with the XP line inside it.
// - "Ten ranks, public thresholds": the look file's rank table with a 28px rank mark
//   before each name; the current rank is the you-row.
// - "Badges" / "24 to earn. 7 earned.": filter chips All, Fitness, Social, Appearance
//   (§8.12) and the badge grid (6.30).
// - "Streak": key-values Current streak, Longest, Freeze this week (and the freeze
//   button, POST /api/streak/freeze), then the month calendar (6.31, §8.23) from
//   GET /api/streak/calendar with the ACTIVE / FROZEN key.
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { BadgeGrid } from "../components/BadgeGrid";
import { BigNumber } from "../components/BigNumber";
import { Button } from "../components/Button";
import { Calendar } from "../components/Calendar";
import { Chips } from "../components/Chips";
import { Note } from "../components/Note";
import { RankMark } from "../components/RankMark";
import { SectionHead } from "../components/SectionHead";
import { Sk } from "../components/StateTile";
import { Table } from "../components/Table";
import { Tag } from "../components/Tag";
import { XpLine } from "../components/XpLine";
import { freezeYesterday, loadCalendar, loadRanks, shiftMonth, todayNow, type RanksData } from "../data/ranks";
import type { BadgeItem, CalendarMonth } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { DEV_SWITCHES } from "../data/mode";
import * as sample from "../mock";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { dayLabel } from "./Today";
import "../components/KeyValues.css";
import "./Marketing.css";
import "./Ranks.css";

const FILTERS = ["All", "Fitness", "Social", "Appearance"];

/** An ISO time → the local day, "Wed 23 Sep". */
function earnedOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return dayLabel(ymd);
}

/** A new user's Ranks (`?state=empty`): Rookie at 0 XP, no badges, no streak. */
function emptyRanks(): RanksData {
  const today = todayNow();
  const cal = sample.calendarFor(today.slice(0, 7), "0000-00-00") as CalendarMonth;
  cal.days = cal.days.map((d) => ({ ...d, active: false, frozen: false, tasks_done: 0 }));
  return {
    xp: sample.xpFor(0),
    badges: { earned: 0, total: sample.badges.total, items: sample.badges.items.map((b) => ({ ...b, earned_at: null })) },
    streak: { current: 0, longest: 0, last_active_date: null, freeze_available: true, freezes_used: 0 },
    calendar: cal,
    today,
  };
}

const skeleton = (
  <div class="sk-set">
    <Sk w="88px" h={88} />
    <Sk w="120px" h={12} />
    <Sk w="40%" h={44} />
    <Sk w="30%" />
  </div>
);

export function Ranks({ search }: { search: string }) {
  useTitle("Ranks");
  const { view, retry } = useData<RanksData>("ranks", (signal) => loadRanks(signal), search, { zone: true });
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
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={DEV_SWITCHES ? emptyRanks() : undefined}>
        {(d) => <RanksView key={d.today} d={d} />}
      </DataView>
    </AppShell>
  );
}

function RanksView({ d }: { d: RanksData }) {
  const [filter, setFilter] = useState("All");
  const [streak, setStreak] = useState(d.streak);
  const [month, setMonth] = useState(d.calendar.month);
  const [cal, setCal] = useState<CalendarMonth>(d.calendar);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [calNote, setCalNote] = useState("");
  const thisMonth = d.today.slice(0, 7);
  useEffect(() => {
    if (month === cal.month) return;
    let live = true;
    setCalNote("");
    loadCalendar(month)
      .then((c) => {
        if (live) setCal(c);
      })
      .catch((e: unknown) => {
        if (!live) return;
        const ui = failureOf(e);
        setCalNote(ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
        setMonth(cal.month);
      });
    return () => {
      live = false;
    };
  }, [month]);

  const freeze = async () => {
    setBusy(true);
    setNote("");
    try {
      const r = await freezeYesterday();
      setStreak(r);
      setNote("Saved.");
      if (cal.month === thisMonth || r.frozen_date.startsWith(cal.month)) setCal(await loadCalendar(cal.month));
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
      else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
    } finally {
      setBusy(false);
    }
  };

  const x = d.xp;
  const shown: BadgeItem[] = filter === "All" ? d.badges.items : d.badges.items.filter((b) => b.category === filter.toLowerCase());
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  return (
    <>
      <section class="row split">
        <div class="tile pd rk-top">
          <RankMark level={x.level} size={88} state="current" />
          <div class="rk-name-block">
            <p class="mono">Level {String(x.level).padStart(2, "0")}</p>
            <h1 class="h2">{x.rank_name}</h1>
            <p class="muted">{x.motto}</p>
          </div>
        </div>
        <div class="tile pd rk-xp">
          <BigNumber label="Current XP" value={num(x.total)} />
          <XpLine flat rank={x.rank_name} xp={`${num(x.total)} XP`} pct={x.pct} next={x.next_rank ? `${num(x.xp_to_next)} to ${x.next_rank}` : "—"} />
        </div>
      </section>

      <section class="ranks rk-ranks" aria-labelledby="ranks-h">
        <SectionHead id="ranks-h" title="Ten ranks, public thresholds" sub="XP only goes up. One freeze a week protects the streak." />
        <div class="tile tw">
          <Table
            caption="Ranks"
            cols={[{ label: "Lvl", cls: "n" }, { label: "Rank", cls: "r" }, { label: "XP needed", cls: "n" }, { label: "Motto", cls: "mot", min: true }]}
            rows={x.ranks.map((r) => ({
              key: String(r.level),
              cls: r.current ? "you" : undefined,
              cells: [
                String(r.level).padStart(2, "0"),
                <span class="rk-cell">
                  <RankMark level={r.level} size={28} state={r.current ? "current" : r.reached ? "done" : "locked"} />
                  <span>
                    {r.name}
                    {r.current && <Tag word="YOU" />}
                  </span>
                </span>,
                num(r.min_xp),
                r.motto,
              ],
            }))}
          />
        </div>
      </section>

      <section aria-labelledby="badges-h">
        <SectionHead id="badges-h" title="Badges" sub={`${d.badges.total} to earn. ${d.badges.earned} earned.`} />
        <div class="rk-chips">
          <Chips filter label="Badge filter" items={FILTERS} selected={filter} onPick={setFilter} />
        </div>
        <BadgeGrid badges={shown.map((b) => ({ key: b.key, name: b.name, earned: b.earned_at ? earnedOn(b.earned_at) : null, how: b.description }))} />
      </section>

      <section aria-labelledby="streak-h">
        <SectionHead id="streak-h" title="Streak" />
        <div class="row rk-streak">
          <div class="kv rk-kv">
            <div class="tile">
              <span class="mono">Current streak</span>
              <b>{days(streak.current)}</b>
            </div>
            <div class="tile">
              <span class="mono">Longest</span>
              <b>{days(streak.longest)}</b>
            </div>
            <div class="tile">
              <span class="mono">Freeze this week</span>
              <b>{streak.freeze_available ? "1 left" : "0 left"}</b>
            </div>
            <div class="tile rk-fz">
              <Button kind="s" disabled={!streak.freeze_available} busy={busy ? "Saving" : null} onClick={freeze}>
                Freeze yesterday
              </Button>
              <Note text={note} />
            </div>
          </div>
          <div class="rk-cal">
            <Calendar
              month={cal.month}
              days={cal.days}
              today={d.today}
              frozenKey
              onPrev={() => setMonth(shiftMonth(cal.month, -1))}
              onNext={() => setMonth(shiftMonth(cal.month, 1))}
              nextDisabled={cal.month >= thisMonth}
            />
            <Note text={calNote} />
          </div>
        </div>
      </section>
    </>
  );
}
