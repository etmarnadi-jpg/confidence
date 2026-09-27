// Final fixes 2/5 (Ethan, 27 Sep 2026): ages 13 and up.
// - AgeQuestion: "How old are you?" with "Under 13", "13 to 17", "18 or older" (the same
//   question as quiz question 1; shown on /age and on /start/account only when the quiz
//   did not already give it, so it is asked one time only: R1-16).
// - AgeStop: the kind stop screen for under 13 ("Confidence is for ages 13 and up.").
//   The caller has already dropped everything they typed (and the account, if one was made).
// - NewHere: "New here? Take the quiz to sign up." linking to /start (on /signin, and on
//   question 1 after an unknown email signed in).
import { navigate } from "../router";
import { AGE_LABELS } from "../quiz";
import { Button } from "./Button";
import { ChoiceTiles } from "./Choice";
import "./AgeQuestion.css";

export type AgeAnswer = "under_13" | "13_17" | "18_plus";

export function AgeQuestion({ value, onChange }: { value: AgeAnswer | null; onChange: (v: AgeAnswer) => void }) {
  return (
    <div class="ageq">
      <p class="ageq-q" id="ageq-h">How old are you?</p>
      <ChoiceTiles
        label="How old are you?"
        options={(["under_13", "13_17", "18_plus"] as const).map((v) => ({ value: v, label: AGE_LABELS[v]! }))}
        value={value}
        onChange={(v) => onChange(v as AgeAnswer)}
      />
    </div>
  );
}

export function AgeStop() {
  return (
    <div class="tile ph agestop" role="status">
      <h1 class="h2">Confidence is for ages 13 and up.</h1>
      <p class="muted">Thank you for stopping by. Nothing you typed was kept.</p>
      <div class="cta">
        <Button kind="s" onClick={() => navigate("/", { replace: true })}>
          Back to the home page
        </Button>
      </div>
    </div>
  );
}

export function NewHere() {
  return (
    <p class="new-here">
      New here? <a href="/start">Take the quiz to sign up.</a>
    </p>
  );
}
