// 10.1 Marketing `/`: the look file, with design spec 10.1's three changes: the footer
// "Looks 1 2 3..." links are gone; "Take the quiz" buttons go to /start and the preview
// note script is gone; the footer has Terms, Privacy and Sign in beside the section links.
// It reads nothing (static). `?invite=<CODE>` is kept for the quiz and redeemed at once
// when the visitor is signed in (shell/landing.ts); `?signed_in=` is handled by App.tsx.
//
// Part E (SIGNIN-CLEANUP-MARK-SPEC section E, the outside review, 26 Sep 2026):
// - the sample score card and the sample day carry the tag "Example: what your day looks
//   like"; the ranks table has no YOU badge and no highlighted row (the sample's XP line
//   moved up into the sample day);
// - "How it works" (three steps, a numbered list, no cards) right under the top, and a
//   questions section before the closing tile; the menu and footer read "How it works /
//   A sample day / Ranks / FAQ";
// - the "120 / 66 / 7 / $0" row is gone; the four weekly numbers sit in one tile, one row;
//   sections are spaced apart instead of boxed; each caption sits under its heading;
// - the ranks table keeps the motto next to the XP number; grey text on this page is
//   --muted (at least 4.5:1, measured in PROGRESS Part E);
// - the sample week follows the visitor's calendar (content.ts sampleWeek).
//
// Calendar K (CALENDAR-SPEC-2026-09-26 section 3): the sample day has the day row too, with
// made-up days for the whole sample week (content.ts sampleDays): today on open (the
// visitor's date), earlier days the record (done or missed), later days the plan only. The
// table and the summary strip follow the picked day; the chart and the weekly numbers stay
// the week so far. One sample week, so no Prev / Next / Today controls; visitors tick nothing.
//
// Fix round 1 (27 Sep 2026): "Sign in" on the desktop bar, in the Menu sheet and under the hero's
// buttons (R1-13); a friend's `?invite=` link says who sent it (R1-14, shell/landing.ts).
import { useEffect, useMemo, useState } from "preact/hooks";
import { BigNumber } from "../components/BigNumber";
import { Button } from "../components/Button";
import { DayRow, dayTabId } from "../components/DayRow";
import { DayTable } from "../components/DayTable";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { Pillars } from "../components/Pillars";
import { SectionHead } from "../components/SectionHead";
import { Table } from "../components/Table";
import { WeekBars } from "../components/WeekBars";
import { XpLine } from "../components/XpLine";
import { marketing as m, sampleDays, sampleWeek } from "../content";
import { midDay, weekLabel } from "../lib/days";
import { useTitle } from "../router";
import { onInvite, readLanding } from "../shell/landing";
import { siteNav } from "../shell/site";
import "./Marketing.css";

function ExampleTag() {
  return <p class="ex-tag">{m.exampleTag}</p>;
}

export function Marketing({ search }: { search: string }) {
  useTitle(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    const l = readLanding(search);
    if (!l.invite) return;
    let live = true;
    void onInvite(l).then((text) => {
      if (live && text) setNote(text);
    });
    return () => {
      live = false;
    };
  }, [search]);
  const nav = siteNav(true);
  const now = useMemo(() => new Date(), []);
  const wk = useMemo(() => sampleWeek(now), [now]);
  const days = useMemo(() => sampleDays(now), [now]);
  const [picked, setPicked] = useState(() => days[wk.today]!.date);
  const day = days.find((x) => x.date === picked) ?? days[wk.today]!;
  return (
    <>
      <Header
        home="#top"
        nav={nav}
        navLabel="Sections"
        spy
        menu
        brand
        menuExtra={{ href: "/signin", label: "Sign in" }}
        action={
          <>
            <Button kind="q" href="/signin" class="hd-signin">
              Sign in
            </Button>
            <Button kind="p" href="/start">
              Take the quiz
            </Button>
          </>
        }
      />
      <main class="mk">
        <section id="top" class="row hero">
          <div class="tile hero-l">
            {/* BH-26: the note after an ?invite= redeem shows at the top, where it is seen. */}
            {note && <Note id="note" text={note} />}
            <h1 class="display">
              Confidence,
              <br />
              <span>measured</span> daily.
            </h1>
            <p class="lede">
              A score out of 100, rebuilt every Monday from <b>the tasks you actually did</b>. Talk does not count.
            </p>
            <div class="cta">
              <Button kind="p" href="/start">
                Take the 3-minute quiz
              </Button>
              <Button kind="s" href="#day">
                See a sample day
              </Button>
            </div>
            {/* R1-13: a returning person (for example after Sign out) finds the way back in here. */}
            <p class="hero-in">
              Have an account? <a href="/signin">Sign in</a>
            </p>
          </div>
          <div class="tile hero-r" aria-label="Example score">
            <div class="ex-head">
              <ExampleTag />
              <Mono>{m.dateLine(now)}</Mono>
            </div>
            <BigNumber label="Confidence score" value={m.score} delta={m.delta} />
            <Pillars bars={m.bars} still />
          </div>
        </section>

        <section id="how" class="how" aria-labelledby="how-h">
          <SectionHead id="how-h" title="Quiz. Plan. Score." sub="How it works, from the first question to the first change in your score." />
          <ol class="steps">
            {m.how.map((s) => (
              <li key={s.n}>
                <span class="step-n" aria-hidden="true">
                  {s.n}
                </span>
                <div>
                  <h3 class="h3">{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="day" aria-labelledby="day-h">
          <SectionHead id="day-h" title="A sample day, line by line" sub="Six small tasks across the day, the most a plan gives, each with the XP it earns." />
          <ExampleTag />
          <div class="row today">
            <div class="tile tw">
              <DayRow
                days={days.map((x) => ({ date: x.date, label: x.aria, count: x.count, today: x.when === "today" }))}
                picked={day.date}
                onPick={setPicked}
                weekLabel={weekLabel(days[0]!.date)}
                weekName="The sample week"
                panelId="sample-day"
              />
              <div id="sample-day" role="tabpanel" aria-labelledby={dayTabId(day.date)}>
                <DayTable when={day.when} caption={`Sample tasks for ${midDay(day.date)}`} groups={day.groups} />
              </div>
            </div>
            <div class="week">
              <div class="tile chart">
                <p class="mono">This week, completion</p>
                <WeekBars values={wk.values} labels={wk.labels} current={wk.today} ariaLabel={wk.aria} still />
              </div>
              <dl class="tile wk4">
                {wk.kv.map((k) => (
                  <div key={k.label}>
                    <dt class="mono">{k.label}</dt>
                    <dd>{k.value}</dd>
                  </div>
                ))}
              </dl>
              <XpLine rank={m.xpLine.rank} xp={m.xpLine.xp} pct={m.xpLine.pct} next={m.xpLine.next} still />
            </div>
          </div>
        </section>

        <section id="ranks" class="ranks" aria-labelledby="ranks-h">
          <SectionHead id="ranks-h" title="Ten ranks, public thresholds" sub="XP only goes up. The times assume a full sample day, 155 XP, every day." />
          <div class="tile tw">
            <Table
              cols={[{ label: "Lvl", cls: "n" }, { label: "Rank", cls: "r" }, { label: "XP needed", cls: "n xp" }, { label: "Motto", cls: "mot", min: true }]}
              rows={m.ranks.map((r) => ({
                key: r.lvl,
                cells: [
                  r.lvl,
                  <>
                    {r.name}
                    <span class="mot-s">{r.motto}</span>
                  </>,
                  r.xp,
                  r.motto,
                ],
              }))}
            />
          </div>
        </section>

        <section id="faq" class="faq" aria-labelledby="faq-h">
          <SectionHead id="faq-h" title="Questions before you start" sub="Short answers. The rest is in the terms and the privacy page." />
          <dl class="qa">
            {m.faq.map((f) => (
              <div key={f.q}>
                <dt class="h3">{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="start" class="tile start">
          <div>
            <h2>Free. No card. No trial.</h2>
            <p>Three minutes of questions, then your first plan and your first score.</p>
          </div>
          <Button kind="p" href="/start">
            Take the 3-minute quiz
          </Button>
        </section>
      </main>
      <Footer sections={nav} brand />
    </>
  );
}
