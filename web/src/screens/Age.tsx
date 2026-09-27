// /age (FULL-BUILD-SPEC §8.1): one tile, H2 "One thing first", the sentence
// "This app is for adults.", the checkbox "I am 18 or older." and a Primary
// "Continue", disabled until ticked. Shown when a route answers age_required.
// Continue sends POST /api/auth/confirm-age { confirmed: true }, then goes back
// to where the visitor was (sessionStorage.age_return, set by src/api.ts), or
// to /app.
// Fix round 1 (R1-22): someone who already confirmed (GET /api/auth/me) goes straight on,
// instead of being asked again.
import { useEffect, useState } from "preact/hooks";
import { api, failureOf, sessionHint } from "../api";
import { Button } from "../components/Button";
import { Checkbox } from "../components/Checkbox";
import { Header } from "../components/Header";
import { Note } from "../components/Note";
import { StateTile } from "../components/StateTile";
import { isMock } from "../data/mode";
import { probeMe } from "../data/onboarding";
import { isSafePath, navigate, useTitle } from "../router";
import "./Age.css";

function takeReturn(): string {
  try {
    const p = sessionStorage.getItem("age_return");
    sessionStorage.removeItem("age_return");
    return isSafePath(p) ? p : "/app";
  } catch {
    return "/app";
  }
}

export function Age() {
  useTitle("Age");
  useEffect(() => {
    if (!sessionHint()) return;
    const ctl = new AbortController();
    probeMe(ctl.signal)
      .then((me) => {
        if (me?.user.age_confirmed) navigate(takeReturn(), { replace: true });
      })
      .catch(() => undefined);
    return () => ctl.abort();
  }, []);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [offline, setOffline] = useState(false);
  const go = async () => {
    setBusy(true);
    setNote("");
    setOffline(false);
    try {
      if (!isMock()) await api.post("/api/auth/confirm-age", { confirmed: true }, { mode: "action" });
      navigate(takeReturn(), { replace: true });
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "offline") setOffline(true);
      else if (ui.kind === "note") setNote(ui.text);
      else if (ui.kind === "fields") setNote(ui.text);
      // BH-25: a 5xx (or anything else) says so; the button comes back.
      else if (ui.kind === "error" || ui.kind === "coach" || ui.kind === "notfound") setNote(ui.kind === "error" && ui.text ? ui.text : "That did not load. Your data is safe.");
      setBusy(false);
    }
  };
  return (
    <>
      <Header home="/" />
      <main>
        {offline ? (
          <StateTile kind="offline" onRetry={go} />
        ) : (
          <div class="tile ph age">
            <h1 class="h2">One thing first</h1>
            <p class="muted">This app is for adults.</p>
            <div>
              <Checkbox checked={ticked} onChange={setTicked} label="I am 18 or older." id="age-18" />
            </div>
            <div class="cta">
              <Button kind="p" disabled={!ticked} busy={busy ? "Saving" : null} onClick={go}>
                Continue
              </Button>
            </div>
            <Note text={note} />
          </div>
        )}
      </main>
    </>
  );
}
