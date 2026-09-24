// 10.15 Voice coach `/app/coach/voice` (§1.7, §8.21).
// - Row 7fr 5fr: the left tile has the mono label "<CATEGORY> · <seconds> S", the
//   prompt in H2 and Secondary "New prompt". The right tile: the timer (6.27)
//   counting up to 01:00, one Primary "Record" that becomes "Stop", and while
//   recording a live 10px level bar following the microphone. Under them the
//   sentence "Your voice is turned into text by your browser. No audio reaches our
//   server."
// - "Type what you said": a textarea shown when the browser has no speech
//   recognition, the microphone is denied, recognition fails, or the browser is
//   offline. The 60 s timer runs either way; Stop (or 01:00) sends the text.
// - Microphone blocked: the Error tile "The microphone is blocked. Allow it in the
//   browser bar, then try again."
// - Result: the transcript tile (filler words in green), then the result block with
//   Confidence / 10, key-values Pace, Fillers, Clarity, the "3 fixes" table and the
//   "Better version" paragraph tile.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api";
import { Bar } from "../components/Bar";
import { Button } from "../components/Button";
import { Field, Textarea } from "../components/Field";
import { Note } from "../components/Note";
import { ResultBlock } from "../components/ResultBlock";
import { Sk, StateTile } from "../components/StateTile";
import { Table } from "../components/Table";
import { Timer } from "../components/Timer";
import type { VoiceAnswer, VoicePrompt } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { loadPrompt, sendVoice } from "../data/voice";
import { fillerParts } from "../lib/coach";
import { canListen, listen, type Listener } from "../lib/speech";
import { shareCard } from "../lib/share";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { clean, num } from "../text";
import "../components/ResultBlock.css";
import "./Voice.css";
import { useWait } from "../lib/wait";

const MAX = 60;

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="90%" h={44} />
    <Sk w="60%" h={44} />
    <Sk w="140px" h={44} />
  </div>
);

/** The transcript with each filler word in green. */
function markFillers(text: string, fillers: string[]): ComponentChildren[] {
  return fillerParts(text, fillers).map((p, i) =>
    p.filler ? (
      <em class="vc-fill" key={i}>
        {p.text}
      </em>
    ) : (
      p.text
    ),
  );
}

export function Voice({ search }: { search: string }) {
  useTitle("Voice coach");
  const [turn, setTurn] = useState(0);
  const { view, retry } = useData<VoicePrompt>(`voice-${turn}`, (signal) => loadPrompt(signal), search);
  return (
    <AppShell area="/app/coach">
      <DataView
        view={view}
        retry={retry}
        skeleton={skeleton}
        limitSample={{ metric: "voice", limit: 5 }}
        empty={{
          label: "Voice coach",
          title: "No prompt yet.",
          text: "Get a prompt, then speak for up to a minute.",
          action: (
            <Button kind="s" onClick={retry}>
              New prompt
            </Button>
          ),
        }}
      >
        {(p) => <VoiceView key={p.key + turn} prompt={p} onNew={() => setTurn((n) => n + 1)} />}
      </DataView>
    </AppShell>
  );
}

type Stage = "idle" | "recording" | "sending";

function VoiceView({ prompt, onNew }: { prompt: VoicePrompt; onNew: () => void }) {
  const [stage, setStage] = useState<Stage>("idle");
  const [typed, setTyped] = useState(() => !canListen() || (typeof navigator !== "undefined" && navigator.onLine === false));
  const [blocked, setBlocked] = useState(false);
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState<number | null>(null);
  const [heard, setHeard] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState<Failure | null>(null);
  const [answer, setAnswer] = useState<VoiceAnswer | null>(null);
  const started = useRef(0);
  const tick = useRef(0);
  const rec = useRef<Listener | null>(null);
  const wait = useWait();
  const textRef = useRef("");
  textRef.current = text;
  const stageRef = useRef<Stage>("idle");
  stageRef.current = stage;
  const lastSent = useRef<{ t: string; s: number } | null>(null);

  useEffect(
    () => () => {
      clearInterval(tick.current);
      rec.current?.cancel();
    },
    [],
  );

  const send = async (transcript: string, seconds: number) => {
    const t = transcript.trim();
    if (!t) {
      setStage("idle");
      setNote(typed ? "Type what you said first." : "Nothing was heard. Try again, or type what you said.");
      if (!typed) setTyped(true);
      return;
    }
    setStage("sending");
    setBusy("Checking");
    setFail(null);
    lastSent.current = { t, s: seconds };
    try {
      const a = await sendVoice({ prompt_key: prompt.key, transcript: t, duration_s: Math.max(1, Math.min(300, Math.round(seconds))) }, { onWait: (w) => setBusy(w ? "Waiting" : "Checking") });
      setAnswer(a);
      setText("");
      setHeard("");
    } catch (e) {
      const ui = failureOf(e);
      wait.hold(ui);
      if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind !== "signin" && ui.kind !== "age") setFail(ui);
    } finally {
      setBusy(null);
      setStage("idle");
    }
  };

  const stop = async () => {
    if (stageRef.current !== "recording") return;
    clearInterval(tick.current);
    const seconds = Math.min(MAX, (Date.now() - started.current) / 1000);
    setSecs(seconds);
    setLevel(null);
    stageRef.current = "sending";
    let transcript = textRef.current;
    if (rec.current) {
      const r = rec.current;
      rec.current = null;
      setStage("sending");
      setBusy("Checking");
      const spoken = await r.stop();
      transcript = spoken || transcript;
    }
    await send(transcript, seconds);
  };

  const record = () => {
    setNote("");
    setFail(null);
    setAnswer(null);
    setHeard("");
    setSecs(0);
    started.current = Date.now();
    setStage("recording");
    stageRef.current = "recording";
    clearInterval(tick.current);
    tick.current = window.setInterval(() => {
      const s = (Date.now() - started.current) / 1000;
      setSecs(Math.min(MAX, s));
      if (s >= MAX) void stop();
    }, 250);
    if (!typed) {
      rec.current = listen({
        onLevel: (p) => setLevel(p),
        onText: (t) => setHeard(t),
        onProblem: (p, words) => {
          // Fall back to typing; the timer keeps running (§1.7). The words heard so far
          // go into the typed box, so nothing said is lost (BH-17).
          rec.current = null;
          setLevel(null);
          if (words) {
            setText((cur) => (cur.trim() ? cur : words));
            textRef.current = textRef.current.trim() ? textRef.current : words;
          }
          setTyped(true);
          if (p === "blocked") setBlocked(true);
        },
      });
    } else {
      requestAnimationFrame(() => document.getElementById("vc-typed")?.focus());
    }
  };

  const retryMic = () => {
    setBlocked(false);
    if (canListen()) setTyped(false);
  };

  const share = async () => {
    if (!answer) return;
    try {
      const r = await shareCard({
        label: `Voice coach · ${clean(prompt.category)}`,
        big: String(answer.result.confidence),
        unit: "/ 10",
        name: "confidence-voice",
        lines: [`Pace ${answer.result.pace_wpm} wpm · Fillers ${answer.result.filler_count} · Clarity ${answer.result.clarity}/10`, ...answer.result.fixes.map(clean)],
      });
      if (r === "saved") setNote("Image saved.");
    } catch {
      setNote("That did not work. Try again.");
    }
  };

  const recording = stage === "recording";
  const res = answer?.result;
  return (
    <>
      <section class="row split">
        <div class="tile pd vc-prompt">
          <p class="mono">
            {prompt.category} · {prompt.seconds} s
          </p>
          <h1 class="h2">{clean(prompt.text)}</h1>
          <div>
            <Button kind="s" disabled={recording || stage === "sending"} onClick={onNew}>
              New prompt
            </Button>
          </div>
        </div>
        {fail ? (
          <VoiceFail
            ui={fail}
            onRetry={() => {
              const last = lastSent.current;
              if (fail.kind === "coach" && last) void send(last.t, last.s);
              else setFail(null);
            }}
          />
        ) : (
          <div class="tile pd vc-rec">
            <Timer label={recording ? "Recording · up to 01:00" : "Up to 01:00"} seconds={secs} progress={(secs / MAX) * 100} />
            {recording && level !== null && (
              <div class="vc-level" aria-hidden="true">
                <Bar pct={level} tone="acc" h={10} still />
              </div>
            )}
            <div class="vc-act">
              {recording ? (
                <Button kind="p" onClick={() => void stop()}>
                  Stop
                </Button>
              ) : (
                <Button kind="p" busy={busy} disabled={wait.waiting} onClick={record}>
                  Record
                </Button>
              )}
            </div>
            {!typed && recording && heard && <p class="muted vc-heard">{heard}</p>}
            <p class="muted vc-say">Your voice is turned into text by your browser. No audio reaches our server.</p>
            <Note text={note} />
          </div>
        )}
      </section>

      {blocked && <StateTile kind="error" text="The microphone is blocked. Allow it in the browser bar, then try again." onRetry={retryMic} />}

      {typed && !answer && (
        <div class="tile pd vc-typed">
          <Field label="Type what you said" id="vc-typed" help="Press Record, type your answer, then Stop.">
            <Textarea id="vc-typed" value={text} onValue={setText} maxLength={6000} disabled={stage === "sending"} />
          </Field>
        </div>
      )}

      {answer && res && (
        <>
          <div class="tile pd vc-tr">
            <p class="mono">What you said</p>
            <p class="read">{markFillers(answer.transcript, res.fillers)}</p>
          </div>
          <ResultBlock
            label={`Voice coach · ${prompt.category}`}
            score={res.confidence}
            unit="/ 10"
            photoKept={null}
            onShare={() => void share()}
            side={
              <div class="vc-kv">
                <div>
                  <p class="mono">Pace</p>
                  <p class="stat-s">
                    {num(res.pace_wpm)} <span class="mono">wpm</span>
                  </p>
                </div>
                <div>
                  <p class="mono">Fillers</p>
                  <p class="stat-s">{num(res.filler_count)}</p>
                </div>
                <div>
                  <p class="mono">Clarity</p>
                  <p class="stat-s">
                    {res.clarity}/10
                  </p>
                </div>
              </div>
            }
            note={<Note text={note} />}
          >
            <div class="row split">
              <div class="tile tw">
                <Table caption="3 fixes" cols={[{ label: "#", cls: "n" }, { label: "3 fixes", cls: "t" }]} rows={res.fixes.map((f, i) => ({ key: String(i), cells: [String(i + 1), clean(f)] }))} />
              </div>
              <div class="tile pd vc-better">
                <p class="mono">Better version</p>
                <p class="read">{clean(res.better_version)}</p>
              </div>
            </div>
          </ResultBlock>
        </>
      )}
    </>
  );
}

function VoiceFail({ ui, onRetry }: { ui: Failure; onRetry: () => void }) {
  if (ui.kind === "limit") return <StateTile kind="limit" limit={{ metric: ui.metric, limit: ui.limit }} />;
  if (ui.kind === "coach") return <StateTile kind="coach" onRetry={onRetry} />;
  if (ui.kind === "offline") return <StateTile kind="offline" onRetry={onRetry} />;
  return <StateTile kind="error" text={ui.kind === "error" ? ui.text : undefined} onRetry={onRetry} />;
}
