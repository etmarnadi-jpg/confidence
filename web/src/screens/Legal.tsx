// 10.24 Terms `/terms` and Privacy `/privacy`: the marketing header and footer,
// one tile with hero padding, the title in H2, the route's `updated` date as a
// mono line ("UPDATED 22 SEP 2026"), and the route's markdown (§8.14) as body
// text, max 40em. No bottom bar.
import { Button } from "../components/Button";
import { Footer } from "../components/Footer";
import { Header } from "../components/Header";
import { Sk } from "../components/StateTile";
import { loadLegal, updatedLine, type LegalPage } from "../data/legal";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { parseMd, renderMd } from "../lib/md";
import { useTitle } from "../router";
import { siteNav } from "../shell/site";
import "./Legal.css";

const NAME: Record<LegalPage, string> = { terms: "Terms", privacy: "Privacy" };

export function Legal({ page, search }: { page: LegalPage; search: string }) {
  useTitle(NAME[page]);
  const { view, retry } = useData(`legal:${page}`, (signal) => loadLegal(page, signal), search);
  const nav = siteNav(false);
  return (
    <>
      <Header home="/" nav={nav} navLabel="Sections" menu action={<Button kind="p" href="/start">Take the quiz</Button>} />
      <main>
        <DataView
          view={view}
          retry={retry}
          emptyData={{ title: NAME[page], updated: null, markdown: "" }}
          skeleton={
            <div class="sk-set">
              <Sk w="40%" h={44} />
              <Sk w="160px" h={12} />
              <Sk w="90%" />
              <Sk w="85%" />
              <Sk w="70%" />
            </div>
          }
        >
          {(d) => (
            <article class="tile ph legal">
              <h1 class="h2">{d.title}</h1>
              <p class="mono">{updatedLine(d.updated)}</p>
              <div class="legal-body">{renderMd(parseMd(d.markdown))}</div>
            </article>
          )}
        </DataView>
      </main>
      <Footer sections={nav} />
    </>
  );
}
