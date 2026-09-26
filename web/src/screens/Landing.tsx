// `/?signed_in=1` (FULL-BUILD-SPEC §1.5): the right sign-in code lands here (Part A;
// the magic link landed here before it). GET
// /api/auth/me, then "save the plan" (shell/save.ts) with the Loading tile while it
// runs (POST /api/quiz/complete can take 20-40 s), then /app (or return_to, /start,
// /age). A 401 here only means "not signed in": the marketing page shows instead.
import { useEffect, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api";
import { Header } from "../components/Header";
import { Sk, StateTile } from "../components/StateTile";
import { probeMe } from "../data/onboarding";
import { navigate, useTitle } from "../router";
import { saveThePlan } from "../shell/save";

export function Landing() {
  useTitle(null);
  const [fail, setFail] = useState<Failure | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setFail(null);
    (async () => {
      const me = await probeMe();
      if (!live) return;
      if (!me) {
        navigate("/", { replace: true });
        return;
      }
      const r = await saveThePlan(me, "/?signed_in=1");
      if (live) navigate(r.go, { replace: true });
    })().catch((e: unknown) => {
      if (!live) return;
      const ui = failureOf(e);
      // The client is already on its way to /signin or /age.
      if (ui.kind === "signin" || ui.kind === "age") return;
      setFail(ui);
    });
    return () => {
      live = false;
    };
  }, [round]);
  const retry = () => setRound((n) => n + 1);
  return (
    <>
      <Header home="/" />
      <main>
        {!fail ? (
          <StateTile
            kind="loading"
            skeleton={
              <div class="sk-set">
                <Sk w="160px" h={12} />
                <Sk w="55%" h={44} />
                <Sk w="80%" />
                <Sk w="65%" />
              </div>
            }
          />
        ) : fail.kind === "offline" ? (
          <StateTile kind="offline" onRetry={retry} />
        ) : fail.kind === "coach" ? (
          <StateTile kind="coach" onRetry={retry} />
        ) : (
          <StateTile kind="error" onRetry={retry} text={fail.kind === "note" || fail.kind === "fields" ? fail.text : fail.kind === "error" ? fail.text : undefined} />
        )}
      </main>
    </>
  );
}
