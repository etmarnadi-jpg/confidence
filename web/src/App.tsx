// The app: one router outlet. Phase B screens: `/`, `/terms`, `/privacy`, `/age`,
// the 404 screen for everything else, and `/dev/components` in the TEST build
// only (VITE_DEV_ROUTES=1; the live build does not contain it at all).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { readSwitches } from "./data/mode";
import { useLoc } from "./router";
import { Age } from "./screens/Age";
import { Legal } from "./screens/Legal";
import { Marketing } from "./screens/Marketing";
import { NotFound } from "./screens/NotFound";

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

const Terms: Screen = ({ search }) => <Legal page="terms" search={search} />;
const Privacy: Screen = ({ search }) => <Legal page="privacy" search={search} />;

function pick(path: string): Screen {
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (p === "/") return Marketing;
  if (p === "/terms") return Terms;
  if (p === "/privacy") return Privacy;
  if (p === "/age") return Age;
  return devRoutes[p] ?? NotFound;
}

export function App() {
  const loc = useLoc();
  readSwitches(loc.search);
  const Screen = pick(loc.path);
  return <Screen key={loc.path} search={loc.search} />;
}
