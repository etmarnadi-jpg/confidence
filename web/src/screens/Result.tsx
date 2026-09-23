// 10.2 Result `/start/result`: the hero pattern. Left tile: mono "YOUR STARTING
// SCORE", Display "You start at 62." (the number green), a lede sentence, Primary
// "Save my plan". Right tile: the Score number with "Average 62", the four pillar
// bars. Under it the facts row (§8.22), all from the answers: the program's days,
// minutes a day, workouts a week, "$0". The score is the local preview (src/score.ts,
// the backend formula); the server computes the real one when the plan is saved.
import { useEffect } from "preact/hooks";
import { BigNumber } from "../components/BigNumber";
import { Button } from "../components/Button";
import { Fact, Facts } from "../components/Fact";
import { Pillars } from "../components/Pillars";
import { StateTile } from "../components/StateTile";
import { forcedState, isMock } from "../data/mode";
import { loadQuiz } from "../data/onboarding";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { quizAnswers } from "../mock";
import { cleanAnswers, isComplete, PROGRAM_DAYS, readPending, type Answers, type QuizStep } from "../quiz";
import { navigate, useTitle } from "../router";
import { AVERAGE_SCORE, quizResult } from "../score";
import { OnboardingHeader } from "./Quiz";
import "./Marketing.css";
import "./Onboarding.css";

function answersNow(): Answers | null {
  return isMock() && !readPending() ? (quizAnswers as Answers) : readPending();
}

export function Result({ search }: { search: string }) {
  useTitle("Result");
  const { view, retry } = useData("quiz", (signal) => loadQuiz(signal), search);
  return (
    <>
      <OnboardingHeader />
      <main>
        <DataView view={view} retry={retry}>
          {(steps) => <ResultView steps={steps} forced={!!forcedState(search)} />}
        </DataView>
      </main>
    </>
  );
}

function ResultView({ steps, forced }: { steps: QuizStep[]; forced: boolean }) {
  const raw = answersNow();
  const done = isComplete(steps, raw);
  useEffect(() => {
    if (!done && !forced) navigate("/start", { replace: true });
  }, [done]);
  if (!raw || !done) return <StateTile kind="loading" />;
  const a = cleanAnswers(steps, raw);
  const r = quizResult(a);
  const days = PROGRAM_DAYS[String(a.program)] ?? 66;
  return (
    <>
      <section class="row hero res">
        <div class="tile hero-l">
          <p class="mono">Your starting score</p>
          <h1 class="display">
            You start at <span>{r.score}</span>.
          </h1>
          <p class="lede">Your answers set it. From here it moves every week with what you actually do.</p>
          <div class="cta">
            <Button kind="p" href="/start/account">
              Save my plan
            </Button>
          </div>
        </div>
        <div class="tile hero-r">
          <BigNumber label="Confidence score" value={r.score} unit={`Average ${AVERAGE_SCORE}`} />
          <Pillars bars={r.bars} />
        </div>
      </section>
      <Facts>
        <Fact value={String(days)} caption="day program" />
        <Fact value={String(a.minutes_per_day ?? "—")} caption="min a day" />
        <Fact value={String(a.gym_days ?? "—")} caption="workouts a week" />
        <Fact value="$0" caption="no card, no trial" />
      </Facts>
    </>
  );
}
