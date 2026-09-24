// The app shell (design spec 6.2, 6.5, §11): the same header on every app screen
// (wordmark to /app, the five-area nav following the route, one primary button
// for the most likely next step on the right) and, at 860px and under, the
// bottom bar with the same five areas. `main.app` leaves room for the bar.
import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";
import { primeProfile } from "../data/profile";
import { APP_NAV, BottomBar } from "../components/BottomBar";
import { Header } from "../components/Header";
import "../components/BottomBar.css";

type Props = {
  /** The area the screen belongs to: "/app", "/app/train", "/app/focus", "/app/coach", "/app/you". */
  area: string;
  action?: ComponentChildren;
  children: ComponentChildren;
  /** An offline note line under the header (§8.16), when the screen has data. */
  note?: ComponentChildren;
  /** false during a live workout: no bottom bar (10.8, it would invite mistakes). */
  bar?: boolean;
  /**
   * false on /admin (8.37): the owner dashboard opens with a password and no session,
   * so the shell must not read the profile (its 401 would send the visitor to /signin).
   */
  prime?: boolean;
};

export function AppShell({ area, action, children, note, bar = true, prime = true }: Props) {
  // The profile's mute switch, read once per app load, so the sounds know it (§1.10).
  useEffect(() => {
    if (prime) primeProfile();
  }, [prime]);
  return (
    <>
      <Header home="/app" nav={APP_NAV} navLabel="Main" current={area} action={action} />
      <main class="app">
        {note}
        {children}
      </main>
      {bar && <BottomBar current={area} />}
    </>
  );
}
