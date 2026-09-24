// 10.11 Focus session `/app/focus/live` (§8.5). Full screen: the header shows only
// the wordmark and a Quiet "End"; no bottom bar. One tile filling the view:
// - running: the timer (6.27) "FOCUS · 25 MIN" counting down, "TODAY'S EXERCISES
//   3 OF 6" under it, Secondary "Take a break". When it reaches 00:00 the client
//   calls finish. "End" abandons the session (no XP).
// - Heartbeats (§8.5): `{ visible }` describes the time SINCE THE PREVIOUS beat.
//   Every 30 s while visible: true. On visibilitychange to hidden: true (the time
//   before was visible), and the 30 s timer stops. Back to visible: false (the time
//   before was hidden), and the timer starts again. If the timer reaches 00:00
//   while hidden, a false beat goes first, then finish. Ending the session (finish,
//   End, a break) first stops the heartbeats and waits for any still on the way, so
//   nothing reaches the API after the session has ended.
// - "Take a break" (the break sheet: "10 push-ups" / "2 minutes of breathing")
//   shows the push-up counter or the breathing block; when it is done the session
//   ENDS as a break (POST .../breaks, +10 XP) and the tile shows a 15:00 countdown
//   labelled BREAK, then Primary "Start a new session" at zero.
// - done: H2 "Session done", Stat "+30 XP", Primary "Back to focus".
// - ended early: H2 "Session ended early", "No XP this time. The timer needs the
//   tab open.", Primary "Start again".
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiFailure, failureOf } from "../api";
import { Breathing } from "../components/Breathing";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { Header } from "../components/Header";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { Stepper } from "../components/Stepper";
import { Timer } from "../components/Timer";
import { abandonFocus, finishFocus, heartbeat, mockSawHidden, startFocus, takeBreak, type Started } from "../data/focus";
import { isMock } from "../data/mode";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { roundsFor, useBreathClock } from "../lib/breath";
import { arrivedByHistory, navigate, useTitle } from "../router";
import "./Focus.css";

type Phase =
  | { kind: "running" }
  | { kind: "exercise"; what: "pushups" | "breathing" }
  | { kind: "break"; until: number; total: number }
  | { kind: "done"; xp: number }
  | { kind: "early" };

const BREATHING_S = 120;
const BREAK_MS = 15 * 60_000;

function readLength(search: string): number | null {
  const n = Number(new URLSearchParams(search).get("length"));
  return n === 25 || n === 50 || n === 90 ? n : null;
}

const skeleton = (
  <div class="sk-set fl-sk">
    <Sk w="160px" h={12} />
    <Sk w="70%" h={160} />
    <Sk w="100%" h={10} />
  </div>
);

export function FocusLive({ search }: { search: string }) {
  useTitle("Focus session");
  const length = useRef(readLength(search)).current;
  const [round, setRound] = useState(0);
  // BH-07: reached by Back / Forward / reload, the page never starts a session: it
  // carries on with a running one, or goes to Focus. "Start again" is a tap.
  const fromHistory = useRef(arrivedByHistory()).current;
  const { view, retry } = useData<(Started & { at: number }) | null>(
    `focus-live:${round}`,
    (signal) => startFocus(length, signal, round === 0 && fromHistory).then((s) => (s ? { ...s, at: Date.now() } : null)),
    search,
  );
  const [running, setRunning] = useState<{ end: () => void } | null>(null);
  const gone = view.status === "ready" && view.data === null;
  useEffect(() => {
    if (gone) navigate("/app/focus", { replace: true });
  }, [gone]);
  return (
    <>
      <Header
        home="/app"
        action={
          running ? (
            <Button kind="q" onClick={running.end}>
              End
            </Button>
          ) : null
        }
      />
      <main class="fl-main">
        <DataView view={view} retry={retry} skeleton={skeleton}>
          {(d) => (d ? <Live key={d.session.id} d={d} search={search} onRunning={setRunning} onAgain={() => setRound((n) => n + 1)} /> : skeleton)}
        </DataView>
      </main>
    </>
  );
}

type LiveProps = { d: Started & { at: number }; search: string; onRunning: (r: { end: () => void } | null) => void; onAgain: () => void };

function Live({ d, search, onRunning, onAgain }: LiveProps) {
  const s = d.session;
  const lengthS = s.length_min * 60;
  // The session's start on this device's clock (the server's elapsed time when it answered).
  const start = useRef(d.at - s.elapsed_seconds * 1000).current;
  const [phase, setPhase] = useState<Phase>(() => {
    const at = isMock() ? new URLSearchParams(search).get("at") : null;
    if (at === "done") return { kind: "done", xp: 30 };
    if (at === "early") return { kind: "early" };
    if (at === "break") return { kind: "break", until: Date.now() + BREAK_MS - 4000, total: BREAK_MS };
    return s.status === "running" ? { kind: "running" } : s.status === "done" ? { kind: "done", xp: s.xp_awarded } : { kind: "early" };
  });
  const [now, setNow] = useState(Date.now());
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState("");
  const [today, setToday] = useState(d.journey ? { n: d.journey.today_exercises, goal: d.journey.goal } : null);
  const finishing = useRef(false);
  const retryAt = useRef(0);
  const active = phase.kind === "running" || phase.kind === "exercise";

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const failNote = (e: unknown) => {
    const ui = failureOf(e);
    setNote(ui.kind === "note" || ui.kind === "fields" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
  };

  // Once the session is being ended (finish, End, a break) no heartbeat may go out,
  // and the ending request waits for any heartbeat still on its way: otherwise the
  // server can get the heartbeat after the session ended and answer 409.
  const closed = useRef(false);
  const inflight = useRef(new Set<Promise<unknown>>());
  const beats = useRef<{ start: () => void; stop: () => void } | null>(null);

  const sendBeat = (visible: boolean) => {
    if (closed.current) return;
    const p: Promise<unknown> = heartbeat(s.id, visible)
      .catch((e: unknown) => {
        // 409 only when the session was ended somewhere else (another tab, or the
        // server closed it): stop and ask for its result.
        if (e instanceof ApiFailure && e.status === 409) void finish();
      })
      .finally(() => inflight.current.delete(p));
    inflight.current.add(p);
  };

  /** No more heartbeats; resolves when the ones already sent have their answers. */
  const closeOut = async () => {
    closed.current = true;
    beats.current?.stop();
    await Promise.all([...inflight.current]);
  };

  /** The ending request failed and the session still runs: heartbeats again. */
  const reopen = () => {
    closed.current = false;
    if (typeof document === "undefined" || document.visibilityState !== "hidden") beats.current?.start();
  };

  const finish = async () => {
    if (finishing.current) return;
    finishing.current = true;
    await closeOut();
    try {
      // Hidden at the end: the time since the last beat was not visible.
      if (!isMock() && typeof document !== "undefined" && document.visibilityState === "hidden") await heartbeat(s.id, false).catch(() => undefined);
      const r = await finishFocus(s.id);
      if (r.result === "done") setPhase({ kind: "done", xp: r.xp_breakdown?.focus ?? r.session.xp_awarded });
      else setPhase({ kind: "early" });
      setNote("");
    } catch (e) {
      failNote(e);
      finishing.current = false;
      retryAt.current = Date.now() + 5000;
      reopen();
    }
  };

  // 00:00 → finish (also while a break exercise is on screen).
  const left = lengthS - (now - start) / 1000;
  useEffect(() => {
    if (active && left <= 0 && Date.now() >= retryAt.current) void finish();
  }, [active, left <= 0, now]);

  // Heartbeats (§8.5).
  useEffect(() => {
    if (!active || isMock()) {
      if (active && isMock()) {
        const onVis = () => document.visibilityState === "hidden" && mockSawHidden();
        document.addEventListener("visibilitychange", onVis);
        return () => document.removeEventListener("visibilitychange", onVis);
      }
      return;
    }
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!timer && !closed.current) timer = setInterval(() => sendBeat(true), 30_000);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    beats.current = { start, stop };
    if (document.visibilityState !== "hidden") start();
    const onVis = () => {
      if (closed.current) return;
      if (document.visibilityState === "hidden") {
        sendBeat(true);
        stop();
      } else {
        sendBeat(false);
        start();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      beats.current = null;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active, s.id]);

  const end = async () => {
    if (finishing.current) return;
    finishing.current = true;
    await closeOut();
    try {
      await abandonFocus(s.id);
      setPhase({ kind: "early" });
    } catch (e) {
      finishing.current = false;
      failNote(e);
      reopen();
    }
  };
  useEffect(() => {
    onRunning(active ? { end: () => void end() } : null);
    return () => onRunning(null);
  }, [active]);

  /** Ends the session as a break. False when the save failed (the exercise screen offers Try again, BH-08). */
  const doBreak = async (body: { kind: "pushups"; reps: number } | { kind: "breathing"; seconds: number }): Promise<boolean> => {
    if (finishing.current) return false;
    finishing.current = true;
    setNote("");
    await closeOut();
    try {
      const r = await takeBreak(s.id, body);
      const span = r.session.ended_at ? Date.parse(r.break_until) - Date.parse(r.session.ended_at) : BREAK_MS;
      const total = Number.isFinite(span) && span > 0 ? span : BREAK_MS;
      setPhase({ kind: "break", until: Date.now() + total, total });
      setToday((t) => (t ? { ...t, n: t.n + 1 } : t));
      setNote(r.break.xp_awarded || r.xp_awarded ? `+${r.break.xp_awarded || r.xp_awarded} XP.` : "");
      return true;
    } catch (e) {
      finishing.current = false;
      failNote(e);
      // The session may have ended meanwhile: ask for its result; else heartbeats again.
      if (e instanceof ApiFailure && e.status === 409) void finish();
      else reopen();
      return false;
    }
  };

  if (phase.kind === "done") {
    return (
      <section class="tile fl-tile">
        <div class="fl-end">
          <h1 class="h2">Session done</h1>
          <p class="stat">+{phase.xp} XP</p>
          {/* BH-07: in place, so Back never lands on this finished session again. */}
          <Button kind="p" onClick={() => navigate("/app/focus", { replace: true })}>
            Back to focus
          </Button>
        </div>
      </section>
    );
  }
  if (phase.kind === "early") {
    return (
      <section class="tile fl-tile">
        <div class="fl-end">
          <h1 class="h2">Session ended early</h1>
          <p class="muted">No XP this time. The timer needs the tab open.</p>
          <Button kind="p" onClick={onAgain}>
            Start again
          </Button>
          <Note text={note} />
        </div>
      </section>
    );
  }
  if (phase.kind === "break") {
    const rest = Math.max(0, Math.ceil((phase.until - now) / 1000));
    return (
      <section class="tile fl-tile">
        <h1 class="vh">Break</h1>
        <Timer label="Break" seconds={rest} progress={Math.min(100, (1 - (phase.until - now) / phase.total) * 100)} />
        <Note text={note} />
        {rest === 0 && (
          <Button kind="p" onClick={onAgain}>
            Start a new session
          </Button>
        )}
      </section>
    );
  }
  if (phase.kind === "exercise" && phase.what === "breathing") {
    return <BreathBreak note={note} onDone={() => doBreak({ kind: "breathing", seconds: BREATHING_S })} onBack={() => setPhase({ kind: "running" })} />;
  }
  if (phase.kind === "exercise") {
    return (
      <section class="tile fl-tile">
        <PushUps onDone={(reps) => doBreak({ kind: "pushups", reps })} onBack={() => setPhase({ kind: "running" })} />
        <Note text={note} />
      </section>
    );
  }
  return (
    <section class="tile fl-tile">
      <h1 class="vh">Focus session</h1>
      <div class="fl-mid">
        <Timer label={`Focus · ${s.length_min} min`} seconds={Math.max(0, Math.ceil(left))} progress={Math.min(100, ((now - start) / 1000 / lengthS) * 100)} />
        <p class="mono">{today ? `Today's exercises ${today.n} of ${today.goal}` : "Today's exercises"}</p>
        <Note text={note} />
      </div>
      <Button kind="s" onClick={() => setSheet(true)}>
        Take a break
      </Button>
      {sheet && (
        <Sheet open onClose={() => setSheet(false)} label="Break · +10 XP" title="Take a break">
          <p class="muted">The break ends this session. Pick one.</p>
          <ChoiceTiles
            label="Break"
            options={[
              { value: "pushups", label: "10 push-ups" },
              { value: "breathing", label: "2 minutes of breathing" },
            ]}
            value={null}
            onChange={(v) => {
              setSheet(false);
              setPhase({ kind: "exercise", what: v === "breathing" ? "breathing" : "pushups" });
            }}
          />
        </Sheet>
      )}
    </section>
  );
}

function PushUps({ onDone, onBack }: { onDone: (reps: number) => Promise<boolean>; onBack: () => void }) {
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div class="fl-end">
      <p class="mono">Break</p>
      <h1 class="h2">{n} push-ups</h1>
      <Stepper label="Push-ups" value={n} min={1} max={500} onChange={setN} />
      <div class="cta">
        <Button kind="q" disabled={busy} onClick={onBack}>
          Back
        </Button>
        <Button
          kind="p"
          busy={busy ? "Saving" : null}
          onClick={async () => {
            setBusy(true);
            const ok = await onDone(n);
            // BH-08: a failed save gives the buttons back (Back, Try again); the note says why.
            if (!ok) {
              setBusy(false);
              setFailed(true);
            }
          }}
        >
          {failed ? "Try again" : "Mark done"}
        </Button>
      </div>
    </div>
  );
}

/** The breathing break: the breathing block (6.28) for two minutes of box breathing. */
function BreathBreak({ note, onDone, onBack }: { note: string; onDone: () => Promise<boolean>; onBack: () => void }) {
  const rounds = roundsFor("box", BREATHING_S / 60);
  const [state, setState] = useState<"breathing" | "saving" | "failed">("breathing");
  const save = async () => {
    setState("saving");
    setState((await onDone()) ? "saving" : "failed");
  };
  const b = useBreathClock("box", rounds, true, () => void save());
  return (
    <>
      <h1 class="vh">Breathing break</h1>
      <Breathing phase={b.phase} phaseSeconds={b.phaseSeconds} count={b.count} />
      <section class="tile pd fl-row">
        <p class="mono">
          Break · round {b.round} of {rounds}
        </p>
        <Note text={note} />
        {state === "failed" ? (
          // BH-08: the break was not saved: try again, or go back to the session.
          <div class="cta">
            <Button kind="q" onClick={onBack}>
              Back
            </Button>
            <Button kind="p" onClick={() => void save()}>
              Try again
            </Button>
          </div>
        ) : (
          !b.done && (
            <Button kind="q" onClick={onBack}>
              Back
            </Button>
          )
        )}
      </section>
    </>
  );
}
