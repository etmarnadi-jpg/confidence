// 10.3 Sign in `/signin`: the hero pattern. Left tile: Display "Welcome back.", the
// email input, Primary "Send my code" (POST /api/auth/code, no answers) and a Quiet
// "Use a password instead" that swaps in a password field (POST /api/auth/login).
// Part A (26 Sep 2026): after the code is sent the form becomes the code screen
// (components/CodeStep.tsx); the right code goes to `/?signed_in=1` (screens/Landing.tsx:
// return_to, else /app; a new address with no quiz goes to /start). Right tile: the
// facts row copy stacked. Phones: one tile. A password sign-in goes to return_to, else /app.
// Part D (26 Sep 2026): the small Aivorlabs mark at the foot of the left tile (email and
// code steps); failures in the error style, not the accent green.
import { forgetProfile } from "../data/profile";
import { NewHere } from "../components/AgeQuestion";
import { useEffect, useState } from "preact/hooks";
import { ApiFailure, failureOf, sessionHint } from "../api";
import { AivorMark } from "../components/AivorMark";
import { Button } from "../components/Button";
import { CodeStep, sendOutcome } from "../components/CodeStep";
import { Field, Input } from "../components/Field";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { Note } from "../components/Note";
import { login, probeMe, sendCode, verifyCode } from "../data/onboarding";
import { marketing } from "../content";
import { isSafePath, navigate, useTitle } from "../router";
import { takeNote } from "../shell/landing";
import { siteNav } from "../shell/site";
import { clean } from "../text";
import "../components/Fact.css";
import "./Marketing.css";
import "./SignIn.css";
import { useWait } from "../lib/wait";

function takeReturnTo(): string {
  try {
    const p = sessionStorage.getItem("return_to");
    sessionStorage.removeItem("return_to");
    return isSafePath(p) && !p.startsWith("/signin") ? p : "/app";
  } catch {
    return "/app";
  }
}

export function SignIn() {
  useTitle("Sign in");
  // Fix round 1 (R1-22): someone already signed in goes on (return_to, else /app) instead of
  // seeing "Welcome back." and the email form.
  useEffect(() => {
    if (!sessionHint()) return;
    const ctl = new AbortController();
    probeMe(ctl.signal)
      .then((me) => {
        if (me) navigate(takeReturnTo(), { replace: true });
      })
      .catch(() => undefined);
    return () => ctl.abort();
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ email: string; wait: number; intro?: string } | null>(null);
  const [note, setNote] = useState(() => takeNote() ?? "");
  // Part D carry-over: true when the note is a failure (error style, not green).
  const [bad, setBad] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  // BH-16: a 429 rate_limited keeps the button off for its N seconds (the shared wait).
  const { waiting } = useWait();

  const show = (e: unknown) => {
    const ui = failureOf(e);
    if (ui.kind === "fields") setErrs(ui.fields);
    else if (ui.kind === "note") {
      setNote(ui.text);
    } else if (ui.kind === "signed_out" && e instanceof ApiFailure) setNote(clean(e.body?.message ?? ""));
    else if (ui.kind === "offline") setNote("Connect to the internet to load this.");
    else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
    setBad(true);
  };

  const submit = async () => {
    const to = email.trim();
    setBusy(true);
    setNote("");
    setBad(false);
    setErrs({});
    try {
      if (usePassword) {
        await login(to, password);
        // BH-22: another account may have used this tab: its units and mute go.
        forgetProfile();
        navigate(takeReturnTo(), { replace: true });
        return;
      }
      const r = await sendCode({ email: to });
      setSent({ email: to, wait: r.resend_after_seconds });
    } catch (e) {
      // A code went to this address a moment ago: that one is still good.
      const o = sendOutcome(e);
      if (o) setSent({ email: to, wait: o.wait, intro: o.text });
      else show(e);
    } finally {
      setBusy(false);
    }
  };
  const again = () => {
    setSent(null);
    setNote("");
    setEmail("");
  };
  const signedIn = () => {
    // BH-22: another account may have used this tab: its units and mute go.
    forgetProfile();
    navigate("/?signed_in=1", { replace: true });
  };
  const ready = !!email.trim() && (!usePassword || !!password) && !waiting;
  const nav = siteNav(false);
  return (
    <>
      <Header home="/" action={<Button kind="p" href="/start">Take the quiz</Button>} />
      <main>
        <section class="row hero si">
          <div class="tile hero-l">
            <h1 class="display">Welcome back.</h1>
            {sent ? (
              <CodeStep
                id="si"
                email={sent.email}
                wait={sent.wait}
                intro={sent.intro}
                submit="Sign in"
                resend={async () => (await sendCode({ email: sent.email })).resend_after_seconds}
                verify={(code) => verifyCode(sent.email, code)}
                onDone={signedIn}
                onChangeEmail={again}
              />
            ) : (
              <>
            <form
              class="si-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready) void submit();
              }}
            >
              <Field label="Email" id="si-email" error={errs.email}>
                <Input id="si-email" type="email" autoComplete="email" inputMode="email" value={email} onValue={setEmail} invalid={!!errs.email} />
              </Field>
              {usePassword && (
                <Field label="Password" id="si-password" error={errs.password}>
                  <Input id="si-password" type="password" autoComplete="current-password" value={password} onValue={setPassword} invalid={!!errs.password} />
                </Field>
              )}
              <div class="cta">
                <Button kind="p" type="submit" disabled={!ready} busy={busy ? (usePassword ? "Checking" : "Sending") : null}>
                  {usePassword ? "Sign in" : "Send my code"}
                </Button>
                <Button
                  kind="q"
                  onClick={() => {
                    setUsePassword(!usePassword);
                    setErrs({});
                    setNote("");
                  }}
                >
                  {usePassword ? "Email me a code instead" : "Use a password instead"}
                </Button>
              </div>
            </form>
                <Note text={note} err={bad} />
              </>
            )}
            {/* Final fixes 2/5 (Ethan): an unknown email is told how to sign up. */}
            <NewHere />
            <p class="avm-line">
              <AivorMark kind="small" />
            </p>
          </div>
          <div class="tile hero-r si-facts">
            {marketing.facts.map((f) => (
              <div class="f" key={f.caption}>
                <b>{f.value}</b>
                <span>{f.caption}</span>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Footer sections={nav} />
    </>
  );
}
