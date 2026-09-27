// 10.25 Not found: the hero pattern, Display "Not here.", lede "That page does
// not exist.", Primary "Go to today". Also shown for a 403 forbidden while a
// screen loads (§1.4), and for /dev/components on the live build.
// Fix round 1 (R1-23): a signed-out visitor gets Primary "Home" (to /); "Go to today" only
// once GET /api/auth/me says the visitor is signed in (it would only land on /signin).
import { useEffect, useState } from "preact/hooks";
import { sessionHint } from "../api";
import { Button } from "../components/Button";
import { probeMe } from "../data/onboarding";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { useTitle } from "../router";
import { siteNav } from "../shell/site";
import "./Marketing.css";

export function NotFound() {
  useTitle("Not found");
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!sessionHint()) return;
    const ctl = new AbortController();
    probeMe(ctl.signal)
      .then((me) => setSignedIn(!!me))
      .catch(() => undefined);
    return () => ctl.abort();
  }, []);
  return (
    <>
      <Header home="/" />
      <main>
        <section class="tile hero-l nf">
          <h1 class="display">Not here.</h1>
          <p class="lede">That page does not exist.</p>
          <div class="cta">
            {signedIn ? (
              <Button kind="p" href="/app">
                Go to today
              </Button>
            ) : (
              <Button kind="p" href="/">
                Home
              </Button>
            )}
          </div>
        </section>
      </main>
      <Footer sections={siteNav(false)} />
    </>
  );
}
