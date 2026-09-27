// /age (FULL-BUILD-SPEC §8.1): one tile, H2 "One thing first", the question
// "How old are you?" ("Under 13", "13 to 17", "18 or older": final fixes 2/5, Ethan
// 27 Sep 2026; the same question as quiz question 1) and a Primary "Continue", disabled
// until answered. Shown when a route answers age_required. Under 13: the account the
// sign-in just made is deleted (DELETE /api/account), nothing typed is kept, and the kind
// stop screen shows. Otherwise Continue sends POST /api/auth/confirm-age { age_band }, then goes back
// to where the visitor was (sessionStorage.age_return, set by src/api.ts), or
// to /app.
// Fix round 1 (R1-22): someone who already confirmed (GET /api/auth/me) goes straight on,
// instead of being asked again.
import { useEffect, useState } from "preact/hooks";
import { api, failureOf, sessionHint } from "../api";
import { Button } from "../components/Button";
import { AgeQuestion, AgeStop, type AgeAnswer } from "../components/AgeQuestion";
import { Header } from "../components/Header";
import { Note } from "../components/Note";
import { StateTile } from "../components/StateTile";
import { isMock } from "../data/mode";
import { probeMe } from "../data/onboarding";
import { dropOnboarding } from "../quiz";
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
  const [band, setBand] = useState<AgeAnswer | null>(null);
  const [stopped, setStopped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [offline, setOffline] = useState(false);
  const go = async () => {
    setBusy(true);
    setNote("");
    setOffline(false);
    try {
      if (band === "under_13") {
        // No account is kept for under 13: the one the sign-in made goes, with every answer.
        if (!isMock()) await api.del("/api/account", { body: { confirm: "DELETE" }, mode: "action" });
        dropOnboarding();
        try {
          sessionStorage.removeItem("age_return");
        } catch {
          /* private mode */
        }
        setStopped(true);
        return;
      }
      if (!isMock()) await api.post("/api/auth/confirm-age", { age_band: band }, { mode: "action" });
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
        {stopped ? (
          <AgeStop />
        ) : offline ? (
          <StateTile kind="offline" onRetry={go} />
        ) : (
          <div class="tile ph age">
            <h1 class="h2">One thing first</h1>
            <AgeQuestion value={band} onChange={setBand} />
            <div class="cta">
              <Button kind="p" disabled={!band} busy={busy ? "Saving" : null} onClick={go}>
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
