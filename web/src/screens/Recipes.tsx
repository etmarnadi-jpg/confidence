// 10.17 Recipes `/app/coach/recipes` (§8.7).
// - Input: the textarea "What's in your kitchen?" or an upload tile (a photo of the
//   ingredients, resized in the browser, §1.6), the goal strip LOSE / KEEP / GAIN
//   (→ cut / maintain / bulk), Primary "Make 3 recipes".
// - Result: three tiles in a row (stacked on phones), each with the Rank-style
//   title, key-values kcal / protein, the ingredients table and the numbered steps
//   table; then ONE Secondary "Save these" (one recipe id holds all three, §8.7).
// - "Saved recipes" table at the bottom (GET /api/coach/recipes?saved=1); a row
//   shows that set again.
// `?state=` shows its state tile where the three recipes go.
import { useState } from "preact/hooks";
import { failureOf, type Failure } from "../api";
import { Button } from "../components/Button";
import { Field, Textarea } from "../components/Field";
import { Note } from "../components/Note";
import { Sk, StateTile } from "../components/StateTile";
import { Strip } from "../components/Strip";
import { Table } from "../components/Table";
import { Upload } from "../components/Upload";
import { forcedState, type ForcedState } from "../data/mode";
import { GOALS, loadSaved, makeRecipes, saveRecipes } from "../data/recipes";
import type { Recipe, RecipeGoal, SavedRecipes } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { resizePhoto } from "../lib/resize";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { clean, num } from "../text";
import { isoDay } from "./Coach";
import "./Recipes.css";
import { useWait } from "../lib/wait";

type Shown = { id: string; recipes: Recipe[]; saved: boolean; seen: string[] };

const GOAL_WORD: Record<string, string> = { cut: "Lose", maintain: "Keep", bulk: "Gain" };

const resultSkeleton = (
  <div class="sk-set">
    <Sk w="140px" h={12} />
    <Sk w="60%" h={24} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Recipes({ search }: { search: string }) {
  useTitle("Recipes");
  const forced = forcedState(search);
  const [savedRound, setSavedRound] = useState(0);
  // The saved table loads on its own; a forced ?state= is drawn once, where the recipes go.
  const saved = useData<SavedRecipes[]>(`recipes-saved-${savedRound}`, (signal) => loadSaved(signal), "");
  const [ingredients, setIngredients] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [goal, setGoal] = useState<RecipeGoal>("maintain");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [fail, setFail] = useState<Failure | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);

  const ready = ingredients.trim().length >= 2 || !!photo;
  const wait = useWait();

  const make = async () => {
    if (!ready || busy || wait.waiting) return;
    setBusy("Making");
    setNote("");
    setFail(null);
    setShown(null);
    try {
      const image = photo ? (await resizePhoto(photo)).base64 : undefined;
      const a = await makeRecipes({ ingredients: ingredients.trim(), goal, ...(image ? { image } : {}) }, { onWait: (w) => setBusy(w ? "Waiting" : "Making") });
      setShown({ id: a.recipe_id, recipes: a.result.recipes, saved: false, seen: a.ingredients_seen ?? [] });
    } catch (e) {
      const ui = failureOf(e);
      wait.hold(ui);
      if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind !== "signin" && ui.kind !== "age") setFail(ui);
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppShell area="/app/coach">
      <section class="row split">
        <div class="tile pd rc-in">
          <h1 class="h2">Recipes</h1>
          <p class="muted read">Three recipes from what you have, with the calories and protein of each.</p>
          <Field label="What's in your kitchen?" id="rc-text">
            <Textarea id="rc-text" value={ingredients} onValue={setIngredients} maxLength={1000} placeholder="Chicken, rice, broccoli, garlic, a lemon" />
          </Field>
          <div class="fl">
            <p class="mono">Goal</p>
            <Strip label="Goal" options={GOALS} value={goal} onChange={(v) => setGoal(v as RecipeGoal)} />
          </div>
          <div>
            <Button kind="p" busy={busy} disabled={!ready || wait.waiting} onClick={() => void make()}>
              Make 3 recipes
            </Button>
          </div>
          <Note text={note} />
        </div>
        <div class="tile pd rc-photo">
          <Upload id="rc-image" label="Ingredients photo" onPick={setPhoto} />
          <p class="muted">Or a photo of what you have. The coach lists what it sees.</p>
        </div>
      </section>

      <Result key={shown?.id ?? "none"} forced={forced} fail={fail} busy={!!busy} shown={shown} onRetry={() => (fail?.kind === "coach" ? void make() : setFail(null))} onSaved={() => {
        setShown((s) => (s ? { ...s, saved: true } : s));
        setSavedRound((n) => n + 1);
      }} />

      <section aria-labelledby="rc-saved-h">
        <div class="sh">
          <h2 id="rc-saved-h">Saved recipes</h2>
          <p>Every set you save stays here.</p>
        </div>
        <DataView view={saved.view} retry={saved.retry}>
          {(items) => (
            <div class="tile tw">
              {items.length ? (
                <Table
                  caption="Saved recipes"
                  cols={[{ label: "Date" }, { label: "Recipes", cls: "t" }, { label: "Goal", cls: "n" }]}
                  rows={items.map((r) => ({
                    key: r.id,
                    onClick: () => {
                      setFail(null);
                      setShown({ id: r.id, recipes: r.result.recipes, saved: true, seen: [] });
                      requestAnimationFrame(() => document.getElementById("rc-result")?.scrollIntoView());
                    },
                    label: `Saved recipes from ${isoDay(r.created_at)}: ${r.result.recipes.map((x) => clean(x.name)).join(", ")}`,
                    cells: [isoDay(r.created_at), r.result.recipes.map((x) => clean(x.name)).join(" · "), GOAL_WORD[r.goal] ?? r.goal],
                  }))}
                />
              ) : (
                <div class="td-empty">
                  <p class="mono">Saved recipes</p>
                  <p class="h2">None saved yet</p>
                  <p class="muted">Make three recipes, then save the set you like.</p>
                </div>
              )}
            </div>
          )}
        </DataView>
      </section>
    </AppShell>
  );
}

type ResultProps = { forced: ForcedState | null; fail: Failure | null; busy: boolean; shown: Shown | null; onRetry: () => void; onSaved: () => void };

function Result({ forced, fail, busy, shown, onRetry, onSaved }: ResultProps) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  if (forced && forced !== "empty") {
    if (forced === "loading") return <StateTile kind="loading" skeleton={resultSkeleton} />;
    if (forced === "limit") return <StateTile kind="limit" limit={{ metric: "recipe", limit: 5 }} />;
    if (forced === "coach") return <StateTile kind="coach" onRetry={onRetry} />;
    if (forced === "offline") return <StateTile kind="offline" onRetry={onRetry} />;
    return <StateTile kind="error" onRetry={onRetry} />;
  }
  if (busy) return <StateTile kind="loading" skeleton={resultSkeleton} />;
  if (fail) {
    if (fail.kind === "limit") return <StateTile kind="limit" limit={{ metric: fail.metric, limit: fail.limit }} />;
    if (fail.kind === "coach") return <StateTile kind="coach" onRetry={onRetry} />;
    if (fail.kind === "offline") return <StateTile kind="offline" onRetry={onRetry} />;
    return <StateTile kind="error" text={fail.kind === "error" ? fail.text : undefined} onRetry={onRetry} />;
  }
  if (!shown) return null;
  const save = async () => {
    setSaving(true);
    setNote("");
    try {
      await saveRecipes(shown.id);
      setNote("Saved.");
      onSaved();
    } catch (e) {
      const ui = failureOf(e);
      setNote(ui.kind === "note" ? ui.text : ui.kind === "offline" ? "Connect to the internet to load this." : "That did not load. Your data is safe.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <section id="rc-result" aria-label="Three recipes" class="rc-res">
      {shown.seen.length > 0 && (
        <div class="tile pd">
          <p class="mono">From your photo</p>
          <p class="rc-seen">{shown.seen.map(clean).join(", ")}</p>
        </div>
      )}
      <div class="row rc-three">
        {shown.recipes.map((r, i) => (
          <article class="tile rc-card" key={i} aria-label={clean(r.name)}>
            <div class="rc-head">
              <p class="mono">
                Recipe {i + 1} · {r.minutes} min
              </p>
              <h2 class="rank rc-name">{clean(r.name)}</h2>
              <div class="rc-kv">
                <div>
                  <p class="mono">Kcal</p>
                  <p class="stat-s">{num(r.calories)}</p>
                </div>
                <div>
                  <p class="mono">Protein</p>
                  <p class="stat-s">
                    {num(r.protein_g)} <span class="mono">g</span>
                  </p>
                </div>
              </div>
            </div>
            <Table caption={`${clean(r.name)}: ingredients`} cols={[{ label: "Ingredients", cls: "t" }]} rows={r.ingredients.map((x, j) => ({ key: String(j), cells: [clean(x)] }))} />
            <Table caption={`${clean(r.name)}: steps`} cols={[{ label: "#", cls: "n" }, { label: "Steps", cls: "t" }]} rows={r.steps.map((x, j) => ({ key: String(j), cells: [String(j + 1), clean(x)] }))} />
          </article>
        ))}
      </div>
      <div class="tile pd rc-save">
        <Button kind="s" busy={saving ? "Saving" : null} disabled={shown.saved} onClick={() => void save()}>
          {shown.saved ? "Saved" : "Save these"}
        </Button>
        <Note text={note} />
      </div>
    </section>
  );
}
