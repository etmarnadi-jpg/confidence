// 10.21 Challenges `/app/you/challenges` (§8.10). A You-area screen.
// - Top row 7fr 5fr: "THIS WEEK", H2 "Challenges", one sentence, Primary "New
//   challenge"; key-values Active, Waiting, Won, Lost.
// - New challenge sheet: choose a friend (choice tiles), choose a quest (choice
//   tiles, this week's library quests), "Until Sunday", Primary "Send challenge".
//   `?to=<friend id>` (from a friend's sheet) opens it with that friend chosen.
// - "Asked of you": pending challenges from friends, Secondary "Accept", Quiet "Decline".
// - "This week": Friend | Quest | You | Them | Ends (the week's Sunday), the
//   leading side's number in green; active ones, then the ones waiting for a friend.
// - "Finished": Friend | Quest | You | Them | Result (Won / Lost).
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { KeyValues } from "../components/KeyValues";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk, StateTile } from "../components/StateTile";
import { statusClass } from "../components/Status";
import { Table, type Group } from "../components/Table";
import { answerChallenge, endsOn, leader, loadChallenges, outcome, sendChallenge, type ChallengesData } from "../data/challenges";
import type { Challenge } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { actionNote } from "./Friends";
import "../components/KeyValues.css";
import "./Friends.css";
import "./Challenges.css";
import { useWait } from "../lib/wait";

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="40%" h={44} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

const EMPTY: ChallengesData = { challenges: { active: [], pending: [], history: [] }, friends: [], quests: [], myId: "" };

export function Challenges({ search }: { search: string }) {
  useTitle("Challenges");
  const { view, retry } = useData<ChallengesData>("challenges", (signal) => loadChallenges(signal), search);
  const online = useOnline();
  const to = new URLSearchParams(search).get("to");
  return (
    <AppShell area="/app/you" note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}>
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={EMPTY}>
        {(d) => <ChallengesView first={d} to={to} />}
      </DataView>
    </AppShell>
  );
}

/** The number cell: green when that side leads (10.21). */
function score(n: number, lead: boolean) {
  return { v: String(n), cls: lead ? "n ch-lead" : "n" };
}

function ChallengesView({ first, to }: { first: ChallengesData; to: string | null }) {
  const { waiting } = useWait();
  const [d, setD] = useState<ChallengesData>(first);
  const [sheet, setSheet] = useState<string | null | false>(to && first.friends.some((f) => f.id === to) ? to : false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const reload = () => loadChallenges(new AbortController().signal).then(setD, () => undefined);
  useEffect(() => {
    // The ?to= switch is used once: the address goes back to the plain screen.
    if (to) navigate("/app/you/challenges", { replace: true });
  }, []);

  const c = d.challenges;
  const received = c.pending.filter((x) => x.direction === "received");
  const sent = c.pending.filter((x) => x.direction === "sent");
  const finished = c.history.filter((x) => x.status === "done");
  const won = finished.filter((x) => outcome(x) === "Won").length;
  const lost = finished.filter((x) => outcome(x) === "Lost").length;
  const who = (x: Challenge) => x.opponent.username ?? "—";

  const answer = async (x: Challenge, yes: boolean) => {
    setBusy(x.id);
    setNote("");
    try {
      await answerChallenge(x.id, yes);
      setNote(yes ? `Challenge on. Ends ${endsOn(x.week_start)}.` : "Challenge declined.");
      await reload();
    } catch (e) {
      setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };

  const weekRow = (x: Challenge) => {
    const lead = x.status === "active" ? leader(x) : null;
    return {
      key: x.id,
      label: `${who(x)}, ${x.title}, you ${x.me.progress}, them ${x.opponent.progress}, ends ${endsOn(x.week_start)}`,
      cells: [{ v: who(x), cls: "t" }, x.title, score(x.me.progress, lead === "me"), score(x.opponent.progress, lead === "them"), { v: endsOn(x.week_start), cls: "n ch-ends" }],
    };
  };
  const week: Group[] = [];
  if (c.active.length) week.push({ label: "Active", rows: c.active.map(weekRow) });
  if (sent.length) week.push({ label: "Waiting for them", rows: sent.map(weekRow) });

  return (
    <>
      <section class="row split">
        <div class="tile pd fr-top">
          <p class="mono">This week</p>
          <h1 class="h2">Challenges</h1>
          <p class="muted read">Pick a friend and one of this week's quests. Most progress by Sunday wins 100 XP.</p>
          <div class="ch-cta">
            <Button kind="p" onClick={() => setSheet(null)}>
              New challenge
            </Button>
          </div>
          <Note text={note} />
        </div>
        <KeyValues
          items={[
            { label: "Active", value: String(c.active.length) },
            { label: "Waiting", value: String(c.pending.length) },
            { label: "Won", value: String(won) },
            { label: "Lost", value: String(lost) },
          ]}
        />
      </section>

      {received.length > 0 && (
        <section aria-labelledby="asked-h">
          <SectionHead id="asked-h" title="Asked of you" sub="Accept and the week's progress starts counting." />
          <div class="tile tw">
            <Table
              caption="Asked of you"
              cols={[
                { label: "Friend and quest", cls: "t" },
                { label: "Ends", cls: "n", min: true },
                { label: "Answer", hide: true },
              ]}
              rows={received.map((x) => ({
                key: x.id,
                cells: [
                  {
                    v: (
                      <span class="ch-two">
                        <span>{who(x)}</span>
                        <span class="muted">{x.title}</span>
                      </span>
                    ),
                    cls: "t",
                  },
                  endsOn(x.week_start),
                  <span class="fr-acts">
                    <Button kind="s" busy={busy === x.id ? "Saving" : null} disabled={waiting || !!busy && busy !== x.id} onClick={() => answer(x, true)}>
                      Accept
                    </Button>
                    <Button kind="q" disabled={waiting || !!busy} onClick={() => answer(x, false)}>
                      Decline
                    </Button>
                  </span>,
                ],
              }))}
            />
          </div>
        </section>
      )}

      <section aria-labelledby="week-h">
        <SectionHead id="week-h" title="This week" sub="Until Sunday. The leader's number is green." />
        {week.length ? (
          <div class="tile tw ch-table">
            <Table
              caption="This week"
              cols={[
                { label: "Friend", cls: "t" },
                { label: "Quest", min: true },
                { label: "You", cls: "n" },
                { label: "Them", cls: "n" },
                { label: "Ends", cls: "n" },
              ]}
              groups={week}
            />
          </div>
        ) : (
          <StateTile
            kind="empty"
            empty={{
              label: "No challenges yet",
              title: "Challenge a friend.",
              text: d.friends.length ? "Pick a friend and one of this week's quests." : "Add a friend first, then challenge them here.",
              action: d.friends.length ? undefined : (
                <Button kind="s" href="/app/you/friends">
                  Find a friend
                </Button>
              ),
            }}
          />
        )}
      </section>

      {finished.length > 0 && (
        <section aria-labelledby="done-h">
          <SectionHead id="done-h" title="Finished" sub="The winner of each week gets 100 XP." />
          <div class="tile tw ch-table">
            <Table
              caption="Finished"
              cols={[{ label: "Friend", cls: "t" }, { label: "Quest", min: true }, { label: "You", cls: "n" }, { label: "Them", cls: "n" }, { label: "Result" }]}
              rows={finished.map((x) => {
                const o = outcome(x);
                const lead = leader(x);
                return {
                  key: x.id,
                  cells: [{ v: who(x), cls: "t" }, x.title, score(x.me.progress, lead === "me"), score(x.opponent.progress, lead === "them"), o ? { v: o, cls: statusClass(o) } : { v: "—", cls: "n" }],
                };
              })}
            />
          </div>
        </section>
      )}

      {sheet !== false && (
        <NewChallenge
          d={d}
          friendId={sheet}
          onClose={() => setSheet(false)}
          onSent={async (x) => {
            setSheet(false);
            setNote(`Challenge sent to ${who(x)}.`);
            await reload();
          }}
        />
      )}
    </>
  );
}

function NewChallenge({ d, friendId, onClose, onSent }: { d: ChallengesData; friendId: string | null; onClose: () => void; onSent: (c: Challenge) => void }) {
  const { waiting } = useWait();
  const [friend, setFriend] = useState<string | null>(friendId ?? (d.friends.length === 1 ? d.friends[0]!.id : null));
  const [quest, setQuest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const send = async () => {
    if (!friend || !quest) return;
    setBusy(true);
    setNote("");
    try {
      onSent(await sendChallenge(friend, quest));
    } catch (e) {
      setNote(actionNote(failureOf(e)));
      setBusy(false);
    }
  };
  const ready = d.friends.length > 0 && d.quests.length > 0;
  return (
    <Sheet
      open
      onClose={onClose}
      label="Until Sunday · 100 XP"
      title="New challenge"
      actions={
        ready ? (
          <Button kind="p" disabled={waiting || !friend || !quest} busy={busy ? "Sending" : null} onClick={send}>
            Send challenge
          </Button>
        ) : (
          <Button kind="s" href="/app/you/friends">
            Find a friend
          </Button>
        )
      }
    >
      {d.friends.length === 0 ? (
        <p class="muted">Add a friend first. Challenges are between friends.</p>
      ) : (
        <>
          <div class="fl">
            <Mono as="span">Friend</Mono>
            <ChoiceTiles label="Friend" options={d.friends.map((f) => ({ value: f.id, label: f.username ?? "—" }))} value={friend} onChange={setFriend} />
          </div>
          <div class="fl">
            <Mono as="span">Quest</Mono>
            {d.quests.length ? (
              <ChoiceTiles label="Quest" options={d.quests.map((q) => ({ value: q.key, label: q.title }))} value={quest} onChange={setQuest} />
            ) : (
              <p class="muted">No quests this week yet. They start with the week's plan.</p>
            )}
          </div>
          <p class="muted">Until Sunday. Whoever makes more progress on the quest by then wins.</p>
        </>
      )}
      <Note text={note} />
    </Sheet>
  );
}
