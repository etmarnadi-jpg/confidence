// 10.14 Scan screens `/app/coach/physique|food|posture|outfit` (§8.3, §8.4, §1.6).
// One pattern for all four:
// - Step 1 (input), row 7fr 5fr: the left tile has the tool name (H2), one muted
//   sentence, the upload tile(s) (physique: front + optional side; posture: side;
//   outfit: photo + occasion chips; food: photo or "Or type what you ate"), then the
//   "Save to my progress" toggle (default off) ABOVE the Primary "Scan" (§8.3: the
//   backend keeps a photo only when the scan request says save: true). The right
//   tile: "What you get" as a small table and "NOT MEDICAL ADVICE. AI GUESS."
// - Step 2 (checking): the upload keeps the photo; the right tile turns into the
//   Loading state; the button reads CHECKING (WAITING while the coach is busy).
// - Step 3 (result): the result block (6.26) with the tool's own layout (§8.4),
//   the kept photo (loaded back from the server) when the toggle was on, and the
//   action row: Secondary "Share as image", Quiet "Delete", "Photo kept" / "Photo
//   not kept". The address becomes ?scan=<id>, so a past scan opens the same way.
// - A refused photo: the Error tile with the tool's sentence. A daily limit, the
//   coach offline (after one retry) or no network: that tile in the right-hand place.
// `?state=` shows each state tile in the right-hand place (empty = the input).
import { PHOTOS_18, usePhotosOff } from "../data/age";
import { useEffect, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api";
import { Bars } from "../components/Bars";
import { Button } from "../components/Button";
import { Chips } from "../components/Chips";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, Textarea } from "../components/Field";
import { MacroSplit } from "../components/MacroSplit";
import { Note } from "../components/Note";
import { ResultBlock } from "../components/ResultBlock";
import { Sk, StateTile } from "../components/StateTile";
import { Table } from "../components/Table";
import { Toggle } from "../components/Toggle";
import { Upload } from "../components/Upload";
import { deleteScan, loadScan, logMeal, REFUSAL, runScan, type ScanInput } from "../data/coach";
import { forcedState, type ForcedState } from "../data/mode";
import type { FoodResult, OutfitResult, PhysiqueResult, PostureResult, Scan as ScanT, ScanKind } from "../data/types";
import { SEVERITY } from "../lib/coach";
import { resizePhoto } from "../lib/resize";
import { shareCard, type ShareCard } from "../lib/share";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { clean, num } from "../text";
import { isoDay, TOOL_NAME } from "./Coach";
import "../components/ResultBlock.css";
import "./Coach.css";
import { useWait } from "../lib/wait";

const SENTENCE: Record<ScanKind, string> = {
  physique: "A front photo in fitted clothes, standing straight, head to feet in frame. A side photo adds detail.",
  food: "A photo of the plate, or a few words about what you ate.",
  posture: "A side photo, standing as you normally do, head to feet in frame.",
  outfit: "A full-length photo of what you are wearing, and where you are going.",
};

const GET: Record<ScanKind, string[]> = {
  physique: ["A score out of 10", "A body-fat range", "Three strengths", "Three priorities", "A 4-week focus"],
  food: ["Calories", "Protein, carbs and fat", "Each item and its weight", "One tip", "Log it as a meal"],
  posture: ["The issues seen, with severity", "Their likely causes", "Three exercises", "One daily habit"],
  outfit: ["A score out of 10", "Fit, colour, proportion, footwear", "Three changes", "What to keep"],
};

export const OCCASIONS = ["Work", "Job interview", "Date", "Wedding", "Party", "Casual"];

type Phase = { k: "input" } | { k: "checking" } | { k: "failed"; ui: Failure } | { k: "opening" } | { k: "result"; scan: ScanT };

type Picked = { front: File | null; side: File | null; image: File | null };

const failText = (ui: Failure): string =>
  ui.kind === "note" || ui.kind === "fields" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.";

/** The right-hand tile for a failure (or a forced ?state=). */
function FailTile({ ui, kind, onRetry }: { ui: Failure | ForcedState; kind: ScanKind; onRetry: () => void }) {
  const k = typeof ui === "string" ? ui : ui.kind;
  if (k === "loading") return <StateTile kind="loading" skeleton={checkingSkeleton} />;
  if (k === "limit") {
    const lim = typeof ui === "object" && ui.kind === "limit" ? { metric: ui.metric, limit: ui.limit } : { metric: "scan", limit: 10 };
    return <StateTile kind="limit" limit={lim} />;
  }
  if (k === "coach") return <StateTile kind="coach" onRetry={onRetry} />;
  if (k === "offline") return <StateTile kind="offline" onRetry={onRetry} />;
  const text = typeof ui === "object" && ui.kind === "error" && ui.text ? ui.text : typeof ui === "string" ? REFUSAL[kind] : undefined;
  return <StateTile kind="error" text={text} onRetry={onRetry} />;
}

const checkingSkeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="45%" h={96} />
    <Sk w="90%" />
    <Sk w="70%" />
    <Sk w="80%" />
  </div>
);

export function ScanScreen({ kind, search }: { kind: ScanKind; search: string }) {
  const name = TOOL_NAME[kind];
  useTitle(name);
  const forced = forcedState(search);
  const scanId = new URLSearchParams(search).get("scan");
  const path = `/app/coach/${kind}`;
  const [phase, setPhase] = useState<Phase>({ k: "input" });
  const [picked, setPicked] = useState<Picked>({ front: null, side: null, image: null });
  const [text, setText] = useState("");
  const [occasion, setOccasion] = useState<string | null>(null);
  const [save, setSave] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [round, setRound] = useState(0);
  // Final fixes 2/5: 13 to 17, the physique, posture and outfit scans are off.
  const photosOff = usePhotosOff() && kind !== "food";

  // A past scan (?scan=<id>) opens its result; leaving ?scan= goes back to the input.
  useEffect(() => {
    if (!scanId) {
      if (phase.k === "result" || phase.k === "opening") setPhase({ k: "input" });
      return;
    }
    if (phase.k === "result" && phase.scan.id === scanId) return;
    const ctl = new AbortController();
    setPhase({ k: "opening" });
    loadScan(scanId, ctl.signal)
      .then((scan) => {
        if (!ctl.signal.aborted) setPhase({ k: "result", scan });
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted && (e as { name?: string })?.name !== "AbortError") setPhase({ k: "failed", ui: failureOf(e) });
      });
    return () => ctl.abort();
  }, [scanId]);

  const wait = useWait();
  const ready =
    kind === "physique" ? !!picked.front : kind === "posture" ? !!picked.side : kind === "outfit" ? !!picked.image && !!occasion : !!picked.image || text.trim().length >= 2;

  const scan = async () => {
    if (!ready || busy || wait.waiting) return;
    setNote("");
    setBusy("Checking");
    setPhase({ k: "checking" });
    try {
      const b64 = async (f: File | null) => (f ? (await resizePhoto(f)).base64 : undefined);
      const input: ScanInput = { save };
      if (kind === "physique") {
        input.front = await b64(picked.front);
        input.side = await b64(picked.side);
      } else if (kind === "posture") input.side = await b64(picked.side);
      else if (kind === "outfit") {
        input.image = await b64(picked.image);
        input.occasion = (occasion ?? "").toLowerCase();
      } else {
        input.image = await b64(picked.image);
        if (text.trim()) input.text = text.trim();
      }
      const s = await runScan(kind, input, { onWait: (w) => setBusy(w ? "Waiting" : "Checking") });
      setPhase({ k: "result", scan: s });
      navigate(`${path}?scan=${encodeURIComponent(s.id)}`, { replace: true });
    } catch (e) {
      const ui = failureOf(e);
      wait.hold(ui);
      if (ui.kind === "note" || ui.kind === "fields") {
        setNote(ui.text);
        setPhase({ k: "input" });
      } else if (ui.kind === "signin" || ui.kind === "age") {
        /* on its way to that screen */
      } else setPhase({ k: "failed", ui });
    } finally {
      setBusy(null);
    }
  };

  const fresh = (msg = "") => {
    setPicked({ front: null, side: null, image: null });
    setText("");
    setOccasion(null);
    setSave(false);
    setRound((n) => n + 1);
    setNote(msg);
    setPhase({ k: "input" });
    navigate(path, { replace: !!msg });
  };

  if (phase.k === "result" || phase.k === "opening" || (scanId && phase.k === "failed")) {
    return (
      <AppShell area="/app/coach">
        {/* The page's one h1 (design spec §9); the result's own label names the scan. */}
        <h1 class="vh">{name}</h1>
        {phase.k === "result" ? (
          <ScanResultView scan={phase.scan} onDeleted={() => fresh("Scan deleted.")} onNew={() => fresh()} />
        ) : phase.k === "opening" ? (
          <StateTile kind="loading" skeleton={checkingSkeleton} />
        ) : (
          <FailTile ui={(phase as { ui: Failure }).ui} kind={kind} onRetry={() => navigate(path)} />
        )}
      </AppShell>
    );
  }

  const right =
    forced && forced !== "empty" ? (
      <FailTile ui={forced} kind={kind} onRetry={() => navigate(path)} />
    ) : phase.k === "checking" ? (
      <StateTile kind="loading" skeleton={checkingSkeleton} />
    ) : phase.k === "failed" ? (
      <FailTile ui={phase.ui} kind={kind} onRetry={() => (phase.ui.kind === "coach" ? void scan() : setPhase({ k: "input" }))} />
    ) : (
      <div class="tile tw sc-get">
        <Table caption="What you get" cols={[{ label: "What you get", cls: "t" }]} rows={GET[kind].map((g) => ({ key: g, cells: [g] }))} />
        <p class="rb-note sc-foot">NOT MEDICAL ADVICE. AI GUESS.</p>
      </div>
    );

  const pick = (k: keyof Picked) => (f: File | null) => {
    setPicked((p) => ({ ...p, [k]: f }));
    if (phase.k === "failed") setPhase({ k: "input" });
  };

  if (photosOff)
    return (
      <AppShell area="/app/coach">
        <div class="tile pd sc-in">
          <h1 class="h2">{name}</h1>
          <p class="photos-18">{PHOTOS_18}</p>
          <div class="cta">
            <Button kind="s" href="/app/coach">
              Back to Coach
            </Button>
          </div>
        </div>
      </AppShell>
    );

  return (
    <AppShell area="/app/coach">
      <section class="row split sc-row" key={round}>
        <div class="tile pd sc-in">
          <h1 class="h2">{name}</h1>
          <p class="muted read">{SENTENCE[kind]}</p>
          {kind === "physique" && (
            <div class="sc-ups">
              <Upload id="sc-front" label="Front photo" onPick={pick("front")} />
              <Upload id="sc-side" label="Side photo · optional" onPick={pick("side")} />
            </div>
          )}
          {kind === "posture" && <Upload id="sc-side" label="Side photo" onPick={pick("side")} />}
          {kind === "outfit" && (
            <>
              <Upload id="sc-image" label="Outfit photo" onPick={pick("image")} />
              <div class="fl">
                <p class="mono" id="sc-occ">
                  Occasion
                </p>
                <Chips label="Occasion" filter items={OCCASIONS} selected={occasion} onPick={setOccasion} />
              </div>
            </>
          )}
          {kind === "food" && (
            <>
              <Upload id="sc-image" label="Food photo" onPick={pick("image")} />
              <Field label="Or type what you ate" id="sc-text">
                <Textarea id="sc-text" value={text} onValue={setText} maxLength={1000} placeholder="Two eggs on toast and a latte" />
              </Field>
            </>
          )}
          <Toggle id="sc-save" label="Save to my progress" checked={save} onChange={setSave} />
          <div>
            <Button kind="p" busy={busy} disabled={!ready || wait.waiting} onClick={() => void scan()}>
              Scan
            </Button>
          </div>
          <Note text={note} />
        </div>
        {right}
      </section>
    </AppShell>
  );
}

// ------------------------------------------------------------------ the result

function shareFor(s: ScanT): ShareCard {
  const day = isoDay(s.created_at);
  const name = `confidence-${s.kind}-${s.created_at.slice(0, 10)}`;
  if (s.kind === "physique") {
    const r = s.result as PhysiqueResult;
    return { label: `Physique scan · ${day}`, big: String(r.overall), unit: "/ 10", name, lines: [`Body fat ${clean(r.body_fat_range)}`, ...r.strengths.map(clean)] };
  }
  if (s.kind === "food") {
    const r = s.result as FoodResult;
    return { label: `Food scan · ${day}`, big: num(r.calories), unit: "kcal", name, lines: [`Protein ${r.protein_g} g · Carbs ${r.carbs_g} g · Fat ${r.fat_g} g`, ...r.items.map((i) => `${clean(i.name)} · ${num(i.calories)} kcal`)] };
  }
  if (s.kind === "posture") {
    const r = s.result as PostureResult;
    return { label: `Posture check · ${day}`, big: String(r.issues.length), unit: r.issues.length === 1 ? "issue" : "issues", name, lines: r.issues.map((i) => `${clean(i.name)} · ${SEVERITY[i.severity] ?? clean(i.severity)}`) };
  }
  const r = s.result as OutfitResult;
  const part = (p: { score: number | null } | null) => (p && p.score !== null ? String(p.score) : "—");
  return {
    label: `Outfit · ${r.occasion ? clean(r.occasion) : day}`,
    big: String(r.score),
    unit: "/ 10",
    name,
    lines: [`Fit ${part(r.fit)} · Colour ${part(r.colour)} · Proportion ${part(r.proportion)} · Footwear ${part(r.footwear)}`, ...r.changes.map(clean)],
  };
}

function ScanResultView({ scan, onDeleted, onNew }: { scan: ScanT; onDeleted: () => void; onNew: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const photoKept = scan.photos.length > 0 ? true : scan.input_text ? null : false;
  const share = async () => {
    setNote("");
    try {
      const r = await shareCard(shareFor(scan));
      if (r === "saved") setNote("Image saved.");
    } catch {
      setNote("That did not work. Try again.");
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await deleteScan(scan.id);
      setConfirm(false);
      onDeleted();
    } catch (e) {
      setNote(failText(failureOf(e)));
      setConfirm(false);
      setBusy(false);
    }
  };
  const common = {
    photoKept,
    onShare: () => void share(),
    onDelete: () => setConfirm(true),
    note: (
      <div class="sc-foot-row">
        <Button kind="q" onClick={onNew}>
          New scan
        </Button>
        <Note text={note} />
      </div>
    ),
  };
  const photos = scan.photos.length ? (
    <div class={scan.photos.length > 1 ? "row halves" : "row"}>
      {scan.photos.map((p, i) => (
        <div class="tile pd sc-photo" key={p.id}>
          <p class="mono">{scan.kind === "physique" ? (i === 0 ? "Front photo" : "Side photo") : "Your photo"}</p>
          <img src={p.url} alt={scan.kind === "physique" ? (i === 0 ? "Front photo" : "Side photo") : "Your photo"} />
        </div>
      ))}
    </div>
  ) : null;
  const day = isoDay(scan.created_at);
  let block;
  if (scan.kind === "physique") {
    const r = scan.result as PhysiqueResult;
    block = (
      <ResultBlock
        {...common}
        label={`Physique scan · ${day}`}
        score={r.overall}
        unit="/ 10"
        extra={
          <div>
            <p class="mono">Body fat</p>
            <p class="stat-s sc-bf">{clean(r.body_fat_range)}</p>
          </div>
        }
        sideTable
        side={<Table caption="Strengths" cols={[{ label: "Strengths", cls: "t" }]} rows={r.strengths.map((s, i) => ({ key: String(i), cells: [clean(s)] }))} />}
      >
        <div class="row split">
          <div class="tile tw">
            <Table caption="Priorities" cols={[{ label: "#", cls: "n" }, { label: "Priorities", cls: "t" }]} rows={r.priorities.map((s, i) => ({ key: String(i), cells: [String(i + 1), clean(s)] }))} />
          </div>
          <div class="tile pd sc-para">
            <p class="mono">4-week focus</p>
            <p class="read">{clean(r.four_week_focus)}</p>
          </div>
        </div>
        {photos}
      </ResultBlock>
    );
  } else if (scan.kind === "food") {
    const r = scan.result as FoodResult;
    block = (
      <ResultBlock
        {...common}
        label={`Food scan · ${day}`}
        score={num(r.calories)}
        unit="kcal"
        summary={clean(r.tip)}
        extra={
          <>
            <MacroSplit protein={r.protein_g} carbs={r.carbs_g} fat={r.fat_g} />
            <LogMeal scanId={scan.id} />
          </>
        }
        sideTable
        side={
          <Table
            caption="Items"
            cols={[{ label: "Item", cls: "t" }, { label: "Grams", cls: "n" }, { label: "Kcal", cls: "n" }]}
            rows={r.items.map((it, i) => ({ key: String(i), cells: [clean(it.name), num(it.grams), num(it.calories)] }))}
          />
        }
      >
        {photos}
      </ResultBlock>
    );
  } else if (scan.kind === "posture") {
    const r = scan.result as PostureResult;
    block = (
      <ResultBlock
        {...common}
        label={`Posture check · ${day}`}
        size="stat"
        score={r.issues.length}
        unit={r.issues.length === 1 ? "issue" : "issues"}
        sideTable
        side={
          <Table
            caption="Issues"
            cols={[{ label: "Issue", cls: "sc-issue" }, { label: "Severity" }, { label: "Likely cause", cls: "t" }]}
            rows={r.issues.map((it, i) => ({ key: String(i), cells: [clean(it.name), { v: SEVERITY[it.severity] ?? clean(it.severity), cls: "sc-sev" }, clean(it.likely_causes.join(", "))] }))}
          />
        }
      >
        <div class="row split">
          <div class="tile tw">
            <Table caption="Exercises" cols={[{ label: "Exercise", cls: "t" }, { label: "Reps", cls: "n" }]} rows={r.exercises.map((x, i) => ({ key: String(i), cells: [clean(x.name), clean(x.reps_or_time)] }))} />
          </div>
          <div class="tile pd sc-para">
            <p class="mono">Daily habit</p>
            <p class="read">{clean(r.daily_habit)}</p>
          </div>
        </div>
        {photos}
      </ResultBlock>
    );
  } else {
    const r = scan.result as OutfitResult;
    const parts: Array<{ label: string; p: { score: number | null; note: string } | null }> = [
      { label: "Fit", p: r.fit },
      { label: "Colour", p: r.colour },
      { label: "Proportion", p: r.proportion },
      { label: "Footwear", p: r.footwear },
    ];
    block = (
      <ResultBlock
        {...common}
        label={`Rate my outfit · ${r.occasion ? clean(r.occasion) : day}`}
        score={r.score}
        unit="/ 10"
        side={<Bars label="Outfit" max={10} rows={parts.map((x) => ({ label: x.label, value: x.p && x.p.score !== null ? x.p.score : null }))} />}
      >
        <div class="tile tw">
          <Table
            caption="How each part scored"
            cols={[{ label: "Part" }, { label: "Score", cls: "n" }, { label: "Note", cls: "t" }]}
            rows={parts.map((x) => ({ key: x.label, cells: [x.label, x.p && x.p.score !== null ? `${x.p.score} / 10` : "—", x.p ? clean(x.p.note) : "—"] }))}
          />
        </div>
        <div class="row split">
          <div class="tile tw">
            <Table caption="Change" cols={[{ label: "#", cls: "n" }, { label: "Change", cls: "t" }]} rows={r.changes.map((c, i) => ({ key: String(i), cells: [String(i + 1), clean(c)] }))} />
          </div>
          <div class="tile pd sc-para">
            <p class="mono">Keep</p>
            <p class="read">{clean(r.keep)}</p>
          </div>
        </div>
        {photos}
      </ResultBlock>
    );
  }
  return (
    <>
      {block}
      <ConfirmDialog
        open={confirm}
        title="Delete this scan"
        sentence={scan.photos.length ? "The result and its photo are removed for good." : "The result is removed for good."}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void remove()}
        busy={busy ? "Deleting" : null}
      />
    </>
  );
}

/** Food: Primary "Log this meal" → POST /api/meals { scan_id }. */
function LogMeal({ scanId }: { scanId: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [note, setNote] = useState("");
  const log = async () => {
    setBusy(true);
    setNote("");
    try {
      await logMeal(scanId);
      setDone(true);
      setNote("Meal logged.");
    } catch (e) {
      setNote(failText(failureOf(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="sc-log">
      {!done && (
        <Button kind="p" busy={busy ? "Logging" : null} onClick={() => void log()}>
          Log this meal
        </Button>
      )}
      <Note text={note} />
    </div>
  );
}
