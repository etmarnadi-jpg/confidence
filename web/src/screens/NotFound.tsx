// 10.25 Not found: the hero pattern, Display "Not here.", lede "That page does
// not exist.", Primary "Go to today". Also shown for a 403 forbidden while a
// screen loads (§1.4), and for /dev/components on the live build.
import { Button } from "../components/Button";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { useTitle } from "../router";
import { siteNav } from "../shell/site";
import "./Marketing.css";

export function NotFound() {
  useTitle("Not found");
  return (
    <>
      <Header home="/" />
      <main>
        <section class="tile hero-l nf">
          <h1 class="display">Not here.</h1>
          <p class="lede">That page does not exist.</p>
          <div class="cta">
            <Button kind="p" href="/app">
              Go to today
            </Button>
          </div>
        </section>
      </main>
      <Footer sections={siteNav(false)} />
    </>
  );
}
