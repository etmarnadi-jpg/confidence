// 10.2 Sign-up `/start/account`: one tile, H2 "Save your plan", the email input
// and Primary "Send my code". It sends
// POST /api/auth/code { email, invite_code?, quiz_answers } so the answers travel with
// the code (§1.5, R8). Part A (26 Sep 2026): then the code screen
// (components/CodeStep.tsx) in the same tile; the right code goes to `/?signed_in=1`,
// which saves the plan (shell/save.ts).
// Already signed in (GET /api/auth/me answers 200): the same tile without the email
// field and Primary "Save my plan", which runs "save the plan" directly.
// Part D (26 Sep 2026): the email and code steps end with the small Aivorlabs mark; the
// email step's failures show in the error style, not the accent green.
// Fix round 1 (27 Sep 2026):
// - R1-15: one line says what happens next: "We email you a 6-digit code. No password."
// - R1-16: 18+ is asked once, as the quiz's first question ("Are you 18 or older?"): that
//   answer is the one the server needs (POST /api/quiz/complete refuses a plan without
//   age_18 = true) and it comes before any personal answer is given. A complete quiz here
//   always has it (the quiz cannot go past question 1 without "Yes"), so the email step no
//   longer asks again; the tick is kept as localStorage.age_ticked = "1" for "save the plan".
//   The signed-in variant shows the tick only when neither the account nor the quiz has it.
// - R1-17: wide windows get a second tile, "What happens next" (the three steps), as /signin
//   has its facts tile, instead of a small form in a full-width empty box.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { failureOf } from "../api";
import { AivorMark } from "../components/AivorMark";
import { Button } from "../components/Button";
import { Checkbox } from "../components/Checkbox";
import { CodeStep, sendOutcome } from "../components/CodeStep";
import { Field, Input } from "../components/Field";
import { Note } from "../components/Note";
import { StateTile } from "../components/StateTile";
import { forcedState, isMock } from "../data/mode";
import { loadQuiz, probeMe, sendCode, verifyCode, type CodeBody } from "../data/onboarding";
import { forgetProfile } from "../data/profile";
import type { Me } from "../data/types";
import { quizAnswers } from "../mock";
import { cleanAnswers, isComplete, readInvite, readPending, setAgeTicked } from "../quiz";
import { ACCOUNT_NEXT, CODE_LINE } from "../lib/code";
import { navigate, useTitle } from "../router";
import { saveThePlan } from "../shell/save";
import { OnboardingHeader } from "./Quiz";
import "./Onboarding.css";
import { busyLabel, useWait } from "../lib/wait";

type Who = { status: "checking" } | { status: "out" } | { status: "in"; me: Me } | { status: "offline" };

export function Account({ search }: { search: string }) {
  useTitle("Account");
  const [who, setWho] = useState<Who>({ status: "checking" });
  const [round, setRound] = useState(0);
  const forced = forcedState(search);
  useEffect(() => {
    const ctl = new AbortController();
    probeMe(ctl.signal)
      .then((me) => setWho(me ? { status: "in", me } : { status: "out" }))
      .catch((e: unknown) => {
        if ((e as { name?: string })?.name === "AbortError") return;
        setWho(failureOf(e).kind === "offline" ? { status: "offline" } : { status: "out" });
      });
    return () => ctl.abort();
  }, [round]);
  let body;
  if (forced === "loading" || who.status === "checking") body = <StateTile kind="loading" />;
  else if (forced === "offline" || who.status === "offline") body = <StateTile kind="offline" onRetry={() => setRound((r) => r + 1)} />;
  else if (forced === "error") body = <StateTile kind="error" onRetry={() => setRound((r) => r + 1)} />;
  else if (who.status === "in") body = <SignedInTile me={who.me} />;
  else body = <EmailTile />;
  return (
    <>
      <OnboardingHeader />
      <main>{body}</main>
    </>
  );
}

function EmailTile() {
  // BH-39: no quiz answers on this device: the quiz first (nothing to save yet).
  useEffect(() => {
    if (!readPending() && !isMock()) navigate("/start", { replace: true });
  }, []);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ body: CodeBody; wait: number; intro?: string } | null>(null);
  const [note, setNote] = useState("");
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  // BH-16: a 429 rate_limited keeps Send off for its N seconds (the shared wait).
  const { waiting } = useWait();
  const send = async () => {
    const to = email.trim();
    setBusy(true);
    setNote("");
    setFieldErr(null);
    try {
      const steps = await loadQuiz();
      const raw = readPending() ?? (isMock() ? quizAnswers : null);
      if (!isComplete(steps, raw)) {
        navigate("/start");
        return;
      }
      // R1-16: the quiz's question 1 answered "Yes" (a complete quiz always has it).
      setAgeTicked(true);
      const invite = readInvite();
      const body: CodeBody = { email: to, ...(invite ? { invite_code: invite } : {}), quiz_answers: cleanAnswers(steps, raw!) };
      try {
        const r = await sendCode(body);
        setSent({ body, wait: r.resend_after_seconds });
      } catch (e) {
        // A code went to this address a moment ago: that one is still good.
        const o = sendOutcome(e);
        if (!o) throw e;
        setSent({ body, wait: o.wait, intro: o.text });
      }
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") setFieldErr(ui.fields.email ?? Object.values(ui.fields)[0] ?? "");
      else if (ui.kind === "note") {
        setNote(ui.text);
      } else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
      else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
    } finally {
      setBusy(false);
    }
  };
  const again = () => {
    setSent(null);
    setNote("");
    setEmail("");
  };
  const ready = !!email.trim() && !waiting;
  if (sent) {
    return (
      <AccountRow>
        <h1 class="h2">Save your plan</h1>
        <CodeStep
          id="acc"
          email={sent.body.email}
          wait={sent.wait}
          intro={sent.intro}
          submit="Save my plan"
          resend={async () => (await sendCode(sent.body)).resend_after_seconds}
          verify={(code) => verifyCode(sent.body.email, code)}
          onDone={() => {
            // BH-22: another account may have used this tab: its units and mute go.
            forgetProfile();
            navigate("/?signed_in=1", { replace: true });
          }}
          onChangeEmail={again}
        />
        <p class="avm-line">
          <AivorMark kind="small" />
        </p>
      </AccountRow>
    );
  }
  return (
    <AccountRow>
      <h1 class="h2">Save your plan</h1>
      <p class="acc-line">{CODE_LINE}</p>
      <form
        class="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void send();
        }}
      >
        <Field label="Email" id="acc-email" error={fieldErr}>
          <Input id="acc-email" type="email" autoComplete="email" inputMode="email" value={email} onValue={setEmail} invalid={!!fieldErr} />
        </Field>
        <div class="cta">
          <Button kind="p" type="submit" disabled={!ready} busy={busy ? "Sending" : null}>
            Send my code
          </Button>
        </div>
      </form>
      <Note text={note} err />
      <p class="avm-line">
        <AivorMark kind="small" />
      </p>
    </AccountRow>
  );
}

/** R1-17: the account step's tile, with "What happens next" beside it on wide windows. */
function AccountRow({ children }: { children: ComponentChildren }) {
  return (
    <section class="row acc-row">
      <div class="tile ph acc">{children}</div>
      <div class="tile acc-next" aria-labelledby="acc-next-h">
        <p class="mono" id="acc-next-h">
          What happens next
        </p>
        <ol>
          {ACCOUNT_NEXT.map((t, i) => (
            <li key={t}>
              <span aria-hidden="true">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function SignedInTile({ me }: { me: Me }) {
  // R1-16: the quiz's question 1 already said 18+ (or the account did): no second tick.
  const quizSaidYes = readPending()?.age_18 === true;
  const askAge = !me.user.age_confirmed && !quizSaidYes;
  const [ticked, setTicked] = useState(!askAge);
  const [busy, setBusy] = useState(false);
  // BH-16: "Waiting" while the model is busy and the plan call waits to try again.
  const [label, setLabel] = useState("Saving");
  const [note, setNote] = useState("");
  const [offline, setOffline] = useState(false);
  const save = async () => {
    setBusy(true);
    setNote("");
    setOffline(false);
    setAgeTicked(ticked);
    try {
      const r = await saveThePlan(me, "/start/account", undefined, busyLabel(setLabel, "Saving"));
      navigate(r.go, { replace: true });
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "offline") setOffline(true);
      else if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind === "coach") setNote("The coach is resting. Everything else works.");
      else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  if (offline) return <StateTile kind="offline" onRetry={save} />;
  return (
    <>
      <div class="tile ph acc">
        <h1 class="h2">Save your plan</h1>
        <div class="form">
          {askAge && <Checkbox checked={ticked} onChange={setTicked} label="I am 18 or older." id="acc-18" disabled={busy} />}
          <div class="cta">
            <Button kind="p" disabled={!ticked} busy={busy ? label : null} onClick={save}>
              Save my plan
            </Button>
          </div>
        </div>
        <Note text={note} err />
      </div>
      {busy && <StateTile kind="loading" />}
    </>
  );
}
