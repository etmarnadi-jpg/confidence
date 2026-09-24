// 10.2 Onboarding quiz: `/start`, `/start/invite` and `/start/:step`.
// - No bottom bar, no nav. Header: the wordmark and a Quiet "Save and leave" (to /).
// - A 6px green progress bar under the header and "Question 7 of 20".
// - One question per screen in one tile filling the view: mono label (the pillar),
//   the question, the answer component, and the action row pinned to the tile's
//   bottom: Quiet "Back", Quiet "Skip" (optional questions), Primary "Next"
//   (disabled until answered). Over 1100px a second tile previews the pillar bars.
// - Answers live in localStorage.pending_quiz (§1.5). Step 1 "No" shows "This app is
//   for adults." and Next stays disabled (§8.25).
// - `/start` shows the invite step first when sign-up is invite-only (GET /api/health);
//   a 403 invite_required anywhere also lands on `/start/invite` (src/api.ts).
import { useEffect, useState } from "preact/hooks";
import { Bar } from "../components/Bar";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { Field, Input, Textarea } from "../components/Field";
import { Header } from "../components/Header";
import { Pillars } from "../components/Pillars";
import { Scale } from "../components/Scale";
import { StateTile } from "../components/StateTile";
import { Stepper } from "../components/Stepper";
import "../components/Bars.css";
import { forcedState } from "../data/mode";
import { cachedSteps, inviteOnly, loadQuiz } from "../data/onboarding";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import {
  cmToFtIn,
  ftInToCm,
  heightCheck,
  isAnswered,
  isComplete,
  numberStart,
  numberStep,
  optionLabel,
  pillarOf,
  readInvite,
  readPending,
  toggleMulti,
  weightCheck,
  writeInvite,
  writePending,
  type Answers,
  type QuizStep,
} from "../quiz";
import { navigate, useTitle } from "../router";
import { previewBars } from "../score";
import { defaultUnits, LB_KG, unitLabel } from "../units";
import "./Onboarding.css";

/** Whether the invite step came first this visit (Back on step 1 returns to it). */
let inviteFirst = false;

export function OnboardingHeader() {
  return (
    <Header
      home="/"
      action={
        <Button kind="q" href="/">
          Save and leave
        </Button>
      }
    />
  );
}

/** `/start`: the invite step when sign-up is invite-only, else question 1. */
export function StartGate() {
  useTitle("Quiz");
  useEffect(() => {
    const ctl = new AbortController();
    inviteOnly(ctl.signal)
      .then((on) => {
        inviteFirst = on;
        navigate(on ? "/start/invite" : "/start/1", { replace: true });
      })
      .catch(() => undefined);
    return () => ctl.abort();
  }, []);
  return (
    <>
      <OnboardingHeader />
      <main>
        <StateTile kind="loading" />
      </main>
    </>
  );
}

/** `/start/invite`: one input, prefilled from `/?invite=` (localStorage.pending_invite). */
export function InviteStep() {
  useTitle("Quiz");
  const [code, setCode] = useState(() => readInvite() ?? "");
  const [busy, setBusy] = useState(false);
  inviteFirst = true;
  const next = () => {
    writeInvite(code);
    setBusy(true);
    loadQuiz()
      .then((steps) => navigate(isComplete(steps, readPending()) ? "/start/account" : "/start/1"))
      .catch(() => navigate("/start/1"));
  };
  return (
    <>
      <OnboardingHeader />
      <main>
        <div class="row qz-row">
          <section class="tile ph qz-q">
            <p class="mono">Invite only</p>
            <h1 class="h2">Your invite code</h1>
            <p class="muted">Sign-up needs a valid invite code right now.</p>
            <form
              class="qz-a"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.trim()) next();
              }}
            >
              <Field label="Invite code" id="invite-code">
                <Input id="invite-code" value={code} onValue={setCode} autoComplete="off" autoCapitalize="characters" spellcheck={false} />
              </Field>
            </form>
            <div class="qz-act">
              <Button kind="q" href="/">
                Back
              </Button>
              <span class="sp" />
              <Button kind="p" disabled={!code.trim()} busy={busy ? "Checking" : null} onClick={next}>
                Next
              </Button>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

/** `/start/:step` (1 to 20). */
export function QuizStepScreen({ n, search }: { n: number; search: string }) {
  useTitle("Quiz");
  const cached = cachedSteps();
  const forced = forcedState(search);
  const { view, retry } = useData("quiz", (signal) => loadQuiz(signal), search);
  const body = (steps: QuizStep[]) => <StepView steps={steps} n={n} />;
  return (
    <>
      <OnboardingHeader />
      <main>
        {cached && !forced ? (
          body(cached)
        ) : (
          <DataView view={view} retry={retry}>
            {body}
          </DataView>
        )}
      </main>
    </>
  );
}

function StepView({ steps, n }: { steps: QuizStep[]; n: number }) {
  const step = steps[n - 1];
  const [answers, setAnswers] = useState<Answers>(() => readPending() ?? {});
  const units = defaultUnits(typeof navigator === "undefined" ? undefined : navigator.language);
  useEffect(() => {
    if (!step) navigate("/start/1", { replace: true });
  }, [step]);
  // A stepper always shows a number, so that number is the answer until changed.
  useEffect(() => {
    if (step && step.type === "number" && answers[step.key] === undefined) set(numberStart(step));
  }, [step?.key]);
  if (!step) return null;
  const value = answers[step.key];
  function set(v: unknown) {
    setAnswers((prev) => {
      const next = { ...prev };
      if (v === undefined) delete next[step!.key];
      else next[step!.key] = v;
      writePending(next);
      return next;
    });
  }
  const last = n >= steps.length;
  const go = () => navigate(last ? "/start/result" : `/start/${n + 1}`);
  const back = () => navigate(n > 1 ? `/start/${n - 1}` : inviteFirst ? "/start/invite" : "/");
  const skip = () => {
    set(undefined);
    go();
  };
  const ok = isAnswered(step, value);
  const pickAny = step.type === "multi" ? " · Pick any" : "";
  return (
    <>
      <div class="qz-prog">
        <Bar pct={(n / steps.length) * 100} tone="acc" h={6} still />
        <p class="mono">
          Question {n} of {steps.length}
        </p>
      </div>
      <div class="row qz-row">
        <section class="tile ph qz-q">
          <p class="mono">
            {pillarOf(step.key)}
            {pickAny}
          </p>
          <h1 class="h2">{step.question}</h1>
          <form
            class="qz-a"
            onSubmit={(e) => {
              e.preventDefault();
              if (ok) go();
            }}
          >
            <Answer step={step} value={value} set={set} units={units} />
            {step.key === "age_18" && value === false && <p class="qz-no">This app is for adults.</p>}
          </form>
          <div class="qz-act">
            <Button kind="q" onClick={back}>
              Back
            </Button>
            <span class="sp" />
            {!step.required && (
              <Button kind="q" onClick={skip}>
                Skip
              </Button>
            )}
            <Button kind="p" disabled={!ok} onClick={go}>
              Next
            </Button>
          </div>
        </section>
        <aside class="tile qz-pre" aria-label="Preview">
          <p class="mono">Confidence score</p>
          <Pillars bars={previewBars(answers)} still />
        </aside>
      </div>
    </>
  );
}

type AnswerProps = { step: QuizStep; value: unknown; set: (v: unknown) => void; units: "metric" | "imperial" };

function Answer({ step, value, set, units }: AnswerProps) {
  const id = `q-${step.key}`;
  const opts = step.options ?? [];
  switch (step.type) {
    case "boolean":
      return (
        <ChoiceTiles
          label={step.question}
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          value={value === true ? "yes" : value === false ? "no" : null}
          onChange={(v) => set(v === "yes")}
        />
      );
    case "multi":
      return (
        <ChoiceTiles
          multi
          label={step.question}
          options={opts.map((o) => ({ value: String(o), label: optionLabel(step, o) }))}
          value={Array.isArray(value) ? value.map(String) : []}
          onChange={(v) => {
            const list = toggleMulti(value, v);
            set(list.length ? list : undefined);
          }}
        />
      );
    case "single":
      return (
        <ChoiceTiles
          label={step.question}
          options={opts.map((o) => ({ value: String(o), label: optionLabel(step, o) }))}
          value={value === undefined || value === null ? null : String(value)}
          onChange={(v) => set(opts.find((o) => String(o) === v))}
        />
      );
    case "scale":
      return (
        <Scale
          label={step.question}
          min={step.min ?? 1}
          max={step.max ?? 10}
          value={typeof value === "number" ? value : null}
          onChange={set}
          ends={["Not at all", "Fully"]}
        />
      );
    case "number":
      return (
        <Stepper
          label={step.question}
          min={step.min ?? 0}
          max={step.max ?? 10}
          step={numberStep(step)}
          value={typeof value === "number" ? value : numberStart(step)}
          onChange={set}
        />
      );
    case "text":
      return step.key === "name" ? (
        <Field label={step.question} id={id} hideLabel>
          <Input id={id} value={typeof value === "string" ? value : ""} onValue={(v) => set(v ? v : undefined)} maxLength={step.max_length ?? 60} autoComplete="given-name" />
        </Field>
      ) : (
        <Field label={step.question} id={id} hideLabel>
          <Textarea id={id} value={typeof value === "string" ? value : ""} onValue={(v) => set(v ? v : undefined)} maxLength={step.max_length ?? 500} />
        </Field>
      );
    case "height_weight":
      return <HeightWeight value={value} set={set} units={units} />;
  }
  return null;
}

/**
 * Height in cm on the wire, weight kept in kg (§1.15). Imperial users type feet and
 * inches (BH-09, MW-2); a value out of range shows a "Check: ..." line and is not kept.
 */
function HeightWeight({ value, set, units }: { value: unknown; set: (v: unknown) => void; units: "metric" | "imperial" }) {
  const v = (value ?? {}) as { height_cm?: number; weight_kg?: number };
  const imperial = units === "imperial";
  const start = typeof v.height_cm === "number" ? cmToFtIn(v.height_cm) : null;
  const [h, setH] = useState(() => (typeof v.height_cm === "number" ? String(v.height_cm) : ""));
  const [ft, setFt] = useState(() => (start ? String(start.ft) : ""));
  const [inch, setInch] = useState(() => (start ? String(start.inch) : ""));
  const [w, setW] = useState(() => (typeof v.weight_kg === "number" ? String(imperial ? Math.round((v.weight_kg / LB_KG) * 2) / 2 : Math.round(v.weight_kg * 10) / 10) : ""));
  const hErr = heightCheck(units, h, ft, inch);
  const wErr = weightCheck(units, w);
  const save = (next: { h?: string; ft?: string; inch?: string; w?: string }) => {
    const hs = next.h ?? h;
    const fs = next.ft ?? ft;
    const is = next.inch ?? inch;
    const ws = next.w ?? w;
    const num = (x: string) => Number(x.replace(",", "."));
    const out: { height_cm?: number; weight_kg?: number } = {};
    if (imperial ? (fs.trim() || is.trim()) && !heightCheck(units, "", fs, is) : hs.trim() && !heightCheck(units, hs)) {
      out.height_cm = imperial ? ftInToCm(fs.trim() ? num(fs) : 0, is.trim() ? num(is) : 0) : Math.round(num(hs));
    }
    if (ws.trim() && !weightCheck(units, ws)) out.weight_kg = Math.round((imperial ? num(ws) * LB_KG : num(ws)) * 10) / 10;
    set(Object.keys(out).length ? out : undefined);
  };
  return (
    <div class="qz-hw">
      {imperial ? (
        <div class="qz-ft">
          <Field label="Height · FT" id="q-height" error={hErr}>
            <Input
              id="q-height"
              type="number"
              inputMode="numeric"
              min={1}
              max={8}
              value={ft}
              invalid={!!hErr}
              onValue={(x) => {
                setFt(x);
                save({ ft: x });
              }}
            />
          </Field>
          <Field label="Height · IN" id="q-inches">
            <Input
              id="q-inches"
              type="number"
              inputMode="numeric"
              min={0}
              max={11}
              value={inch}
              invalid={!!hErr}
              onValue={(x) => {
                setInch(x);
                save({ inch: x });
              }}
            />
          </Field>
        </div>
      ) : (
        <Field label="Height · CM" id="q-height" error={hErr}>
          <Input
            id="q-height"
            type="number"
            inputMode="decimal"
            min={50}
            max={260}
            value={h}
            invalid={!!hErr}
            onValue={(x) => {
              setH(x);
              save({ h: x });
            }}
          />
        </Field>
      )}
      <Field label={`Weight · ${unitLabel(units)}`} id="q-weight" error={wErr}>
        <Input
          id="q-weight"
          type="number"
          inputMode="decimal"
          value={w}
          invalid={!!wErr}
          onValue={(x) => {
            setW(x);
            save({ w: x });
          }}
        />
      </Field>
    </div>
  );
}
