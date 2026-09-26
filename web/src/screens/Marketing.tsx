// 10.1 Marketing `/`: exactly the look file, with design spec 10.1's three
// changes: the footer "Looks 1 2 3..." links are gone; "Take the quiz" buttons
// go to /start and the preview note script is gone; the footer has Terms,
// Privacy and Sign in beside the section links. It reads nothing (static).
// `?invite=<CODE>` is kept for the quiz and redeemed at once when the visitor is
// signed in (shell/landing.ts); `?signed_in=` is handled by App.tsx.
import { useEffect, useState } from "preact/hooks";
import { BigNumber } from "../components/BigNumber";
import { Fact, Facts } from "../components/Fact";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { Pillars } from "../components/Pillars";
import { SectionHead } from "../components/SectionHead";
import { statusClass } from "../components/Status";
import { SummaryStrip } from "../components/SummaryStrip";
import { Table } from "../components/Table";
import { Tag } from "../components/Tag";
import { WeekBars } from "../components/WeekBars";
import { XpLine } from "../components/XpLine";
import { Button } from "../components/Button";
import { marketing as m } from "../content";
import { useTitle } from "../router";
import { onInvite, readLanding } from "../shell/landing";
import { siteNav } from "../shell/site";
import "./Marketing.css";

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
  return (
    <>
      <Header home="#score" nav={nav} navLabel="Sections" spy menu brand action={<Button kind="p" href="/start">Take the quiz</Button>} />
      <main>
        <section id="score" class="row hero">
          <div class="tile hero-l">
            <p class="mono">{m.dateLine()}</p>
            {/* BH-26: the note after an ?invite= redeem shows at the top, where it is seen. */}
            {note && <Note id="note" text={note} />}
            <h1 class="display">
              Confidence,
              <br />
              <span>measured</span> daily.
            </h1>
            <p class="lede">
              A score out of 100, rebuilt every week from <b>what you actually did</b>. Tasks, training, focus and scans count. Talk does not.
            </p>
            <div class="cta">
              <Button kind="p" href="/start">
                Take the 3-minute quiz
              </Button>
              <Button kind="s" href="#today">
                See a day
              </Button>
            </div>
          </div>
          <div class="tile hero-r">
            <BigNumber label="Confidence score" value={m.score} delta={m.delta} />
            <Pillars bars={m.bars} still />
          </div>
        </section>

        <Facts>
          {m.facts.map((f) => (
            <Fact key={f.caption} value={f.value} caption={f.caption} />
          ))}
        </Facts>

        <section id="today">
          <SectionHead title="Today, line by line" sub="Nine small tasks across the day. Each shows its time and its XP." />
          <div class="row today">
            <div class="tile tw">
              <Table
                cols={[{ label: "Task", cls: "t" }, { label: "Min", cls: "n", min: true }, { label: "XP", cls: "n" }, { label: "Status" }]}
                groups={m.today.map((g) => ({
                  label: g.slot,
                  rows: g.tasks.map((t) => ({
                    key: t.title,
                    cls: t.done ? "done" : undefined,
                    cells: [t.title, String(t.min), String(t.xp), { v: t.done ? "Done" : "Open", cls: statusClass(t.done ? "Done" : "Open") }],
                  })),
                }))}
              />
              <SummaryStrip left={m.summary.left} right={m.summary.right} />
            </div>
            <div class="week">
              <div class="tile chart">
                <p class="mono">This week, completion</p>
                <WeekBars values={m.week.values} labels={m.week.labels} current={m.week.today} ariaLabel={m.week.aria} still />
              </div>
              <KeyValues items={m.weekKv} />
            </div>
          </div>
        </section>

        <section id="ranks" class="ranks">
          <SectionHead title="Ten ranks, public thresholds" sub="XP only goes up. One freeze a week protects the streak." />
          <div class="tile tw">
            <Table
              cols={[{ label: "Lvl", cls: "n" }, { label: "Rank", cls: "r" }, { label: "XP needed", cls: "n" }, { label: "Motto", cls: "mot", min: true }]}
              rows={m.ranks.map((r) => ({
                key: r.lvl,
                cls: r.you ? "you" : undefined,
                cells: [
                  r.lvl,
                  r.you ? (
                    <>
                      {r.name}
                      <Tag word="YOU" />
                    </>
                  ) : (
                    r.name
                  ),
                  r.xp,
                  r.motto,
                ],
              }))}
            />
          </div>
          <XpLine rank={m.xpLine.rank} xp={m.xpLine.xp} pct={m.xpLine.pct} next={m.xpLine.next} still />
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
