// The app: one router outlet.
// - `/` marketing (and the `?signed_in=` / `?invite=` handlers, §1.5), `/terms`,
//   `/privacy`, `/age`, the 404 screen for everything else.
// - Onboarding (10.2): `/start`, `/start/1` to `/start/20`,
//   `/start/result`, `/start/account`. Sign in (10.3): `/signin`.
// - The app: `/app` (Today, 10.4), `/app/ranks` (10.6), `/app/train` (10.7),
//   `/app/train/live` (10.8, with the picker 10.9), `/app/focus` (10.10),
//   `/app/focus/live` (10.11), `/app/breathe` (10.12), `/app/coach` (10.13), the
//   scans `/app/coach/physique|food|posture|outfit` (10.14), `/app/coach/voice`
//   (10.15), `/app/coach/chat` (10.16), `/app/coach/recipes` (10.17), `/app/stats`
//   (10.18), `/app/you` (10.19), `/app/you/friends` (10.20), `/app/you/challenges`
//   (10.21), `/app/you/settings` (10.22), `/admin` (10.23).
// - `/dev/components` in the TEST build only (VITE_DEV_ROUTES=1).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { readSwitches } from "./data/mode";
import { navigate, useLoc } from "./router";
import { linkErrorNote, passNote, readLanding } from "./shell/landing";
import { Account } from "./screens/Account";
import { Age } from "./screens/Age";
import { Landing } from "./screens/Landing";
import { Legal } from "./screens/Legal";
import { Marketing } from "./screens/Marketing";
import { NotFound } from "./screens/NotFound";
import { QuizStepScreen, StartGate } from "./screens/Quiz";
import { Ranks } from "./screens/Ranks";
import { Result } from "./screens/Result";
import { SignIn } from "./screens/SignIn";
import { Today } from "./screens/Today";
import { Train } from "./screens/Train";
import { Workout } from "./screens/Workout";
import { Focus } from "./screens/Focus";
import { FocusLive } from "./screens/FocusLive";
import { Breathe } from "./screens/Breathe";
import { Coach } from "./screens/Coach";
import { ScanScreen } from "./screens/Scan";
import { Voice } from "./screens/Voice";
import { CoachChat } from "./screens/CoachChat";
import { Recipes } from "./screens/Recipes";
import { Stats } from "./screens/Stats";
import { You } from "./screens/You";
import { Friends } from "./screens/Friends";
import { Challenges } from "./screens/Challenges";
import { Settings } from "./screens/Settings";
import { Admin } from "./screens/Admin";

type Screen = ComponentType<{ search: string }>;

/** Loads a screen's code on first use. */
function lazy(load: () => Promise<Screen>): Screen {
  let done: Screen | null = null;
  return function Lazy(props: { search: string }) {
    const [C, setC] = useState<Screen | null>(() => done);
    useEffect(() => {
      if (!C) void load().then((c) => setC(() => (done = c)));
    }, []);
    return C ? <C {...props} /> : null;
  };
}

const devRoutes: Record<string, Screen> = {};
if (import.meta.env.VITE_DEV_ROUTES === "1") {
  devRoutes["/dev/components"] = lazy(() => import("./screens/DevComponents").then((m) => m.DevComponents));
}

const Physique: Screen = ({ search }) => <ScanScreen kind="physique" search={search} />;
const Food: Screen = ({ search }) => <ScanScreen kind="food" search={search} />;
const Posture: Screen = ({ search }) => <ScanScreen kind="posture" search={search} />;
const Outfit: Screen = ({ search }) => <ScanScreen kind="outfit" search={search} />;

const Terms: Screen = ({ search }) => <Legal page="terms" search={search} />;
const Privacy: Screen = ({ search }) => <Legal page="privacy" search={search} />;

/** `/?signed_in=0&error=<code>` → /signin with the note for that code (§1.5). */
function LinkFailed({ search }: { search: string }) {
  useEffect(() => {
    passNote(linkErrorNote(readLanding(search).error));
    navigate("/signin", { replace: true });
  }, []);
  return null;
}

/** `/`: the marketing page, or the sign-in link's landing. */
const Home: Screen = ({ search }) => {
  const l = readLanding(search);
  if (l.signedIn === "1") return <Landing />;
  if (l.signedIn === "0") return <LinkFailed search={search} />;
  return <Marketing search={search} />;
};

const STATIC: Record<string, Screen> = {
  "/": Home,
  "/terms": Terms,
  "/privacy": Privacy,
  "/age": Age,
  "/start": StartGate,
  "/start/result": Result,
  "/start/account": Account,
  "/signin": SignIn,
  "/app": Today,
  "/app/ranks": Ranks,
  "/app/train": Train,
  "/app/train/live": Workout,
  "/app/focus": Focus,
  "/app/focus/live": FocusLive,
  "/app/breathe": Breathe,
  "/app/coach": Coach,
  "/app/coach/physique": Physique,
  "/app/coach/food": Food,
  "/app/coach/posture": Posture,
  "/app/coach/outfit": Outfit,
  "/app/coach/voice": Voice,
  "/app/coach/chat": CoachChat,
  "/app/coach/recipes": Recipes,
  "/app/stats": Stats,
  "/app/you": You,
  "/app/you/friends": Friends,
  "/app/you/challenges": Challenges,
  "/app/you/settings": Settings,
  "/admin": Admin,
};

function norm(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function App() {
  const loc = useLoc();
  readSwitches(loc.search);
  const p = norm(loc.path);
  const step = /^\/start\/(\d{1,2})$/.exec(p);
  const n = step ? Number(step[1]) : 0;
  if (n >= 1 && n <= 20) return <QuizStepScreen key={p} n={n} search={loc.search} />;
  // Any other `/start/...` (an old bookmark of the invite step, removed in Part B,
  // or a step out of range) starts the quiz instead of showing the 404 screen.
  if (p.startsWith("/start/") && !STATIC[p]) return <StartGate key={p} />;
  const Screen = STATIC[p] ?? devRoutes[p] ?? NotFound;
  // `/` keys on its landing state too, so the marketing page and the sign-in
  // landing never share one mounted screen.
  const key = p === "/" ? `/${readLanding(loc.search).signedIn ?? ""}` : p;
  return <Screen key={key} search={loc.search} />;
}
