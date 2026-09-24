// 10.3 Sign in `/signin`: the hero pattern. Left tile: Display "Welcome back.", the
// email input, Primary "Send my sign-in link" (POST /api/auth/magic-link, no
// answers) and a Quiet "Use a password instead" that swaps in a password field
// (POST /api/auth/login). Right tile: the facts row copy stacked. Phones: one tile.
// After a failed link (`/?signed_in=0&error=`) the note reads "That link has
// expired. Send a new one." A password sign-in goes to return_to, else /app.
import { forgetProfile } from "../data/profile";
import { useEffect, useState } from "preact/hooks";
import { ApiFailure, failureOf } from "../api";
import { Button } from "../components/Button";
import { Field, Input } from "../components/Field";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { Note } from "../components/Note";
import { login, sendLink } from "../data/onboarding";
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [note, setNote] = useState(() => takeNote() ?? "");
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
  };

  const submit = async () => {
    const to = email.trim();
    setBusy(true);
    setNote("");
    setErrs({});
    try {
      if (usePassword) {
        await login(to, password);
        // BH-22: another account may have used this tab: its units and mute go.
        forgetProfile();
        navigate(takeReturnTo(), { replace: true });
        return;
      }
      await sendLink({ email: to });
      setSent(to);
      setNote(`Link sent to ${to}. It works for 15 minutes.`);
    } catch (e) {
      show(e);
    } finally {
      setBusy(false);
    }
  };
  const again = () => {
    setSent(null);
    setNote("");
    setEmail("");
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
            <form
              class="si-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (ready && !sent) void submit();
              }}
            >
              <Field label="Email" id="si-email" error={errs.email}>
                <Input id="si-email" type="email" autoComplete="email" inputMode="email" value={email} onValue={setEmail} disabled={!!sent} invalid={!!errs.email} />
              </Field>
              {usePassword && (
                <Field label="Password" id="si-password" error={errs.password}>
                  <Input id="si-password" type="password" autoComplete="current-password" value={password} onValue={setPassword} invalid={!!errs.password} />
                </Field>
              )}
              <div class="cta">
                {sent ? (
                  <Button kind="q" onClick={again}>
                    Use a different email
                  </Button>
                ) : (
                  <>
                    <Button kind="p" type="submit" disabled={!ready} busy={busy ? (usePassword ? "Checking" : "Sending") : null}>
                      {usePassword ? "Sign in" : "Send my sign-in link"}
                    </Button>
                    <Button
                      kind="q"
                      onClick={() => {
                        setUsePassword(!usePassword);
                        setErrs({});
                        setNote("");
                      }}
                    >
                      {usePassword ? "Use a sign-in link instead" : "Use a password instead"}
                    </Button>
                  </>
                )}
              </div>
            </form>
            <Note text={note} />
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
