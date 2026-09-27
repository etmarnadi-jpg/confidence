// 10.13 Coach `/app/coach` (§8.13). Header nav current: COACH; header primary "Scan".
// - Section head "Coach" / "Seven tools. Every result is yours to keep or delete."
// - The tools as a table: Tool | What it does | Today ("2 of 10" from GET /api/usage);
//   the whole row opens the tool. On phones the What-it-does column hides and its
//   text wraps under the tool name as a muted second line.
// - "Recent scans" (§8.13): Date | Tool | Result | Saved from GET /api/coach/scans?limit=10;
//   a row opens that scan's result.
import { PERSON_PHOTO_PATHS, PHOTOS_18, usePhotosOff } from "../data/age";
import { Button } from "../components/Button";
import { Sk } from "../components/StateTile";
import { Table } from "../components/Table";
import { loadCoach, type CoachData } from "../data/coach";
import type { ScanKind, UsageMetric } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { Note } from "../components/Note";
import { localDay, scanCell } from "../lib/coach";
import { dayLabel } from "./Today";
import "./Coach.css";

export const TOOL_NAME: Record<ScanKind, string> = {
  physique: "Physique scan",
  food: "Food scanner",
  posture: "Posture check",
  outfit: "Rate my outfit",
};

type Tool = { name: string; what: string; href: string; metric: UsageMetric };

export const TOOLS: Tool[] = [
  { name: "Physique scan", what: "A score, a body-fat range and what to work on.", href: "/app/coach/physique", metric: "scan" },
  { name: "Food scanner", what: "Calories and macros from a photo or a few words.", href: "/app/coach/food", metric: "scan" },
  { name: "Posture check", what: "Issues from a side photo, with three exercises.", href: "/app/coach/posture", metric: "scan" },
  { name: "Rate my outfit", what: "A score for the occasion and three changes.", href: "/app/coach/outfit", metric: "scan" },
  { name: "Voice coach", what: "Speak for a minute. Get pace, fillers and fixes.", href: "/app/coach/voice", metric: "voice" },
  { name: "Chat", what: "Ask the coach about your plan, your week, anything.", href: "/app/coach/chat", metric: "chat" },
  { name: "Recipes", what: "Three recipes from what is in your kitchen.", href: "/app/coach/recipes", metric: "recipe" },
];

/** "Wed 23 Sep" for an ISO time, in this browser's time zone. */
export function isoDay(iso: string): string {
  return dayLabel(localDay(iso));
}

/** A forced ?state=empty: a new user's Coach (nothing used today, no scans). */
const EMPTY: CoachData = {
  usage: {
    date: "",
    usage: {
      scan: { used: 0, limit: 10, left: 10 },
      chat: { used: 0, limit: 60, left: 60 },
      voice: { used: 0, limit: 5, left: 5 },
      plan_regen: { used: 0, limit: 1, left: 1 },
      recipe: { used: 0, limit: 5, left: 5 },
    },
  },
  scans: [],
};

const skeleton = (
  <div class="sk-set">
    <Sk w="30%" h={12} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Coach({ search }: { search: string }) {
  useTitle("Coach");
  const { view, retry } = useData<CoachData>("coach", (signal) => loadCoach(signal), search);
  const online = useOnline();
  // Final fixes 2/5: 13 to 17, the photo tools of the person are hidden.
  const photosOff = usePhotosOff();
  return (
    <AppShell
      area="/app/coach"
      action={
        <Button kind="p" href={photosOff ? "/app/coach/food" : "/app/coach/physique"}>
          Scan
        </Button>
      }
      note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      <div class="sh">
        <h1 class="h2">Coach</h1>
        <p>{photosOff ? "Four" : "Seven"} tools. Every result is yours to keep or delete.</p>
      </div>
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={EMPTY}>
        {(d) => <CoachView d={d} photosOff={photosOff} />}
      </DataView>
    </AppShell>
  );
}

function CoachView({ d, photosOff }: { d: CoachData; photosOff: boolean }) {
  const u = d.usage.usage;
  const tools = photosOff ? TOOLS.filter((t) => !PERSON_PHOTO_PATHS.has(t.href)) : TOOLS;
  return (
    <>
      <div class="tile tw">
        <Table
          caption="Coach tools"
          cols={[{ label: "Tool", cls: "co-name" }, { label: "What it does", cls: "t", min: true }, { label: "Today", cls: "n" }]}
          rows={tools.map((t) => {
            const m = u[t.metric];
            const today = m ? `${m.used} of ${m.limit}` : "—";
            return {
              key: t.href,
              onClick: () => navigate(t.href),
              label: `${t.name}. ${t.what} Today ${today}.`,
              cells: [
                {
                  v: (
                    <span class="co-tool">
                      <span class="rank">{t.name}</span>
                      <span class="co-what">{t.what}</span>
                    </span>
                  ),
                },
                { v: t.what, cls: "co-wide" },
                today,
              ],
            };
          })}
        />
        {photosOff && <p class="photos-18">{PHOTOS_18}</p>}
      </div>

      <section aria-labelledby="recent-h">
        <div class="sh">
          <h2 id="recent-h">Recent scans</h2>
          <p>Saved ones stay. The rest go after 30 days.</p>
        </div>
        <div class="tile tw">
          {d.scans.length ? (
            <Table
              caption="Recent scans"
              cols={[{ label: "Date" }, { label: "Tool", cls: "t" }, { label: "Result", cls: "n" }, { label: "Saved", cls: "n", min: true }]}
              rows={d.scans.map((s) => ({
                key: s.id,
                onClick: () => navigate(`/app/coach/${s.kind}?scan=${encodeURIComponent(s.id)}`),
                label: `${TOOL_NAME[s.kind]}, ${isoDay(s.created_at)}, ${scanCell(s)}`,
                cells: [isoDay(s.created_at), TOOL_NAME[s.kind] ?? s.kind, scanCell(s), s.saved ? "Yes" : "No"],
              }))}
            />
          ) : (
            <div class="td-empty">
              <p class="mono">Recent scans</p>
              <p class="h2">No scans yet</p>
              <p class="muted">Your scan results show here. Pick a tool above.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
