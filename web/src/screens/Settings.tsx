// 10.22 Settings `/app/you/settings`. A You-area screen. Groups as tiles, each a
// mono label and rows in alternating tones, a label on the left and a control on
// the right. Every control saves on its own (PATCH /api/profile) and says "Saved."
// - Profile: name, username, photo (256 × 256 centre crop, §1.6), goals (choice
//   tiles), units (KG / LB strip).
// - Reminders: morning plan time, evening review time, streak-at-risk and weekly
//   plan toggles (R9), "Turn on notifications" (§1.9: subscribe runs inside the
//   tap; where push cannot work, the home-screen sentence instead).
// - Sound: mute toggle (§1.10).
// - Account: "Set a password" (sheet), "Sign out everywhere", "Export my data" (a
//   JSON download), "Delete my account" (confirm, type DELETE).
// - Part D (26 Sep 2026): the last line is the small Aivorlabs mark.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { ApiFailure, failureOf, rateWaitUntil, type Failure } from "../api";
import { AivorMark } from "../components/AivorMark";
import { Button } from "../components/Button";
import { ChoiceTiles } from "../components/Choice";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Field, Input } from "../components/Field";
import { Note } from "../components/Note";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { Strip } from "../components/Strip";
import { Toggle } from "../components/Toggle";
import { DEV_SWITCHES, isMock } from "../data/mode";
import { deleteAccount, exportData, loadSettings, removeAvatar, saveProfile, setPassword, signOut, signOutEverywhere, uploadAvatar, type ProfilePatch, type SettingsData } from "../data/settings";
import type { FullProfile } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { avatarPhoto } from "../lib/avatar";
import { PushBlocked, sendTestPush, turnOffPush, turnOnPush, type PushState } from "../lib/push";
import { navigate, useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { passNote } from "../shell/landing";
import { useOnline } from "../shell/online";
import * as sample from "../mock";
import { Avatar } from "./Avatar";
import { actionNote } from "./Friends";
import "./Settings.css";
import { useWait } from "../lib/wait";

const GOALS = [
  { value: "social", label: "Social" },
  { value: "fitness", label: "Fitness" },
  { value: "mindset", label: "Mindset" },
  { value: "looks", label: "Looks" },
];

export const PUSH_INSTALL = "Add this site to your home screen first, then turn on notifications here.";

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="100%" h={44} />
    <Sk w="100%" h={44} />
    <Sk w="100%" h={44} />
  </div>
);

export function Settings({ search }: { search: string }) {
  useTitle("Settings");
  const { view, retry } = useData<SettingsData>("settings", (signal) => loadSettings(signal), search);
  const online = useOnline();
  return (
    <AppShell area="/app/you" note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}>
      <div class="sh">
        <h1 class="h2">Settings</h1>
        <p>Each change saves as you make it.</p>
      </div>
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={DEV_SWITCHES ? emptySettings() : undefined}>
        {(d) => <SettingsView d={d} />}
      </DataView>
    </AppShell>
  );
}

/** A new user's Settings (`?state=empty`): no name, no photo, the defaults. */
function emptySettings(): SettingsData {
  const profile = { ...sample.me.profile, name: null, avatar_url: null, avatar_key: null, goals: [] } as unknown as FullProfile;
  return { profile, me: sample.me as unknown as SettingsData["me"], vapidKey: null, push: "off" };
}

/** One settings row: the label on the left, the control on the right. */
function Row({ label, id, children, stack, error }: { label: string; id?: string; children: ComponentChildren; stack?: boolean; error?: string | null }) {
  return (
    <div class={stack ? "se-row stack" : id ? "se-row fld" : "se-row"}>
      {id ? (
        <label class="se-lab" for={id}>
          {label}
        </label>
      ) : (
        <span class="se-lab">{label}</span>
      )}
      <div class="se-ctl">
        {children}
        {error && (
          <p class="fe" id={id ? `${id}-msg` : undefined}>
            Check: {error}
          </p>
        )}
      </div>
    </div>
  );
}

type Errs = Partial<Record<keyof ProfilePatch, string>>;

function SettingsView({ d }: { d: SettingsData }) {
  const [p, setP] = useState<FullProfile>(d.profile);
  const [name, setName] = useState(p.name ?? "");
  const [username, setUsername] = useState(p.username ?? "");
  const [errs, setErrs] = useState<Errs>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const note = (group: string, text: string) => setNotes((n) => ({ ...n, [group]: text }));

  /** Saves one change; on failure puts the error under the field or in the group's note. */
  const save = async (group: string, patch: ProfilePatch): Promise<boolean> => {
    // BH-16: during a 429 rate_limited wait no change is sent; the note says how long.
    const left = Math.ceil((rateWaitUntil() - Date.now()) / 1000);
    if (left > 0) {
      note(group, `Slow down. Try again in ${left} seconds.`);
      return false;
    }
    note(group, "");
    setErrs((e) => {
      const n = { ...e };
      for (const k of Object.keys(patch)) delete n[k as keyof ProfilePatch];
      return n;
    });
    try {
      const next = await saveProfile(patch);
      setP(next);
      // BH-36: the fields show what the server kept ("Sam" is saved as "sam").
      if ("username" in patch) setUsername(next.username ?? "");
      if ("name" in patch) setName(next.name ?? "");
      note(group, "Saved.");
      return true;
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") {
        setErrs((x) => ({ ...x, ...(ui.fields as Errs) }));
      } else note(group, actionNote(ui));
      return false;
    }
  };

  return (
    <>
      <div class="row halves se-grid">
        <ProfileGroup
          d={d}
          p={p}
          setP={setP}
          name={name}
          setName={setName}
          username={username}
          setUsername={setUsername}
          errs={errs}
          save={save}
          note={notes.profile}
          setNote={(t) => note("profile", t)}
        />
        <RemindersGroup d={d} p={p} save={save} note={notes.reminders} setNote={(t) => note("reminders", t)} errs={errs} />
      </div>
      <div class="row halves se-grid">
        <section class="tile pd se-grp" aria-labelledby="se-sound">
          <p class="mono" id="se-sound">
            Sound
          </p>
          <div class="se-rows">
            <div class="se-row">
              <Toggle label="Mute sounds" checked={p.muted} onChange={(v) => void save("sound", { muted: v })} id="se-muted" />
            </div>
          </div>
          <Note text={notes.sound} />
        </section>
        <AccountGroup />
      </div>
      <p class="avm-line se-mark">
        <AivorMark kind="small" />
      </p>
    </>
  );
}

type ProfileProps = {
  d: SettingsData;
  p: FullProfile;
  setP: (p: FullProfile) => void;
  name: string;
  setName: (s: string) => void;
  username: string;
  setUsername: (s: string) => void;
  errs: Errs;
  save: (group: string, patch: ProfilePatch) => Promise<boolean>;
  note?: string;
  setNote: (t: string) => void;
};

function ProfileGroup({ p, setP, name, setName, username, setUsername, errs, save, note, setNote }: ProfileProps) {
  const { waiting } = useWait();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pick = async (f: File | null | undefined) => {
    if (!f) return;
    if (!/^image\/(jpeg|png)$/.test(f.type)) {
      setNote("Pick a JPG or PNG photo.");
      return;
    }
    setBusy("photo");
    setNote("");
    try {
      const a = await avatarPhoto(f);
      setP(await uploadAvatar(a.base64, a.preview));
      setNote("Photo saved.");
    } catch (e) {
      const ui = failureOf(e);
      setNote(e instanceof ApiFailure ? actionNote(ui) : "That photo could not be read. Try another.");
    } finally {
      setBusy(null);
      if (file.current) file.current.value = "";
    }
  };
  const unpick = async () => {
    setBusy("remove");
    setNote("");
    try {
      setP(await removeAvatar());
      setNote("Photo removed.");
    } catch (e) {
      setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };
  // BH-15: the tiles follow each tap at once; saves go one at a time, each with the
  // latest choice, and a failed save puts back what the server has.
  const [goals, setGoals] = useState<string[]>(p.goals ?? []);
  const want = useRef(goals);
  const kept = useRef(goals);
  const saving = useRef(false);
  const flush = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      for (;;) {
        const sent = want.current;
        if (!(await save("profile", { goals: sent }))) {
          want.current = kept.current;
          setGoals(kept.current);
          break;
        }
        kept.current = sent;
        if (want.current === sent) break;
      }
    } finally {
      saving.current = false;
    }
  };
  return (
    <section class="tile pd se-grp" aria-labelledby="se-profile">
      <p class="mono" id="se-profile">
        Profile
      </p>
      <div class="se-rows">
        <Row label="Name" id="se-name" error={errs.name}>
          <Input
            id="se-name"
            value={name}
            onValue={setName}
            maxLength={60}
            autoComplete="name"
            invalid={!!errs.name}
            onChange={() => {
              const v = name.trim();
              if (v !== (p.name ?? "")) void save("profile", { name: v || null });
            }}
          />
        </Row>
        <Row label="Username" id="se-username" error={errs.username}>
          <Input
            id="se-username"
            value={username}
            onValue={setUsername}
            maxLength={20}
            autoComplete="username"
            autoCapitalize="none"
            spellcheck={false}
            invalid={!!errs.username}
            onChange={() => {
              const v = username.trim().toLowerCase();
              // An empty field saves nothing and shows the saved username again (BH-36).
              if (!v) setUsername(p.username ?? "");
              else if (v !== (p.username ?? "")) void save("profile", { username: v });
            }}
          />
        </Row>
        <Row label="Photo">
          <div class="se-photo">
            <Avatar url={p.avatar_url} name={p.name} username={p.username} />
            <div class="se-btns">
              <Button kind="s" busy={busy === "photo" ? "Saving" : null} disabled={!!busy} onClick={() => file.current?.click()}>
                {p.avatar_url ? "Change photo" : "Upload photo"}
              </Button>
              {p.avatar_url && (
                <Button kind="q" busy={busy === "remove" ? "Removing" : null} disabled={waiting || !!busy} onClick={unpick}>
                  Remove
                </Button>
              )}
            </div>
            <input ref={file} id="se-photo" class="vh" type="file" accept="image/jpeg,image/png" aria-label="Photo" onChange={(e) => void pick((e.currentTarget as HTMLInputElement).files?.[0])} />
          </div>
        </Row>
        <Row label="Goals" stack>
          <ChoiceTiles
            multi
            cols={2}
            label="Goals"
            options={GOALS}
            value={goals}
            onChange={(g) => {
              const cur = want.current;
              const next = cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g];
              want.current = next;
              setGoals(next);
              void flush();
            }}
          />
        </Row>
        <Row label="Units">
          <Strip
            label="Units"
            value={p.units === "imperial" ? "imperial" : "metric"}
            onChange={(u) => void save("profile", { units: u as "metric" | "imperial" })}
            options={[
              { value: "metric", label: "KG" },
              { value: "imperial", label: "LB" },
            ]}
          />
        </Row>
      </div>
      <Note text={note} />
    </section>
  );
}

function RemindersGroup({ d, p, save, note, setNote, errs }: { d: SettingsData; p: FullProfile; save: ProfileProps["save"]; note?: string; setNote: (t: string) => void; errs: Errs }) {
  const { waiting } = useWait();
  const [morning, setMorning] = useState(p.notify_morning);
  const [evening, setEvening] = useState(p.notify_evening);
  const [push, setPush] = useState<PushState>(d.push);
  const [busy, setBusy] = useState<string | null>(null);
  const time = (v: string, key: "notify_morning" | "notify_evening") => {
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) && v !== p[key]) void save("reminders", { [key]: v });
  };

  // Runs inside the tap: the permission prompt is the first thing it waits for.
  const turnOn = async () => {
    setBusy("on");
    setNote("");
    try {
      if (isMock()) setPush("on");
      else {
        if (!d.vapidKey) throw new Error("no key");
        await turnOnPush(d.vapidKey);
        setPush("on");
      }
      setNote("Notifications on. Send a test to check.");
    } catch (e) {
      if (e instanceof PushBlocked) {
        if (e.answer === "denied") setPush("blocked");
        else setNote("Notifications were not allowed. Try again and choose Allow.");
      } else if (e instanceof ApiFailure) setNote(actionNote(e.ui));
      else setNote("Notifications could not be turned on here. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const turnOff = async () => {
    setBusy("off");
    setNote("");
    try {
      if (!isMock()) await turnOffPush();
      setPush("off");
      setNote("Notifications off in this browser.");
    } catch (e) {
      setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };
  const test = async () => {
    setBusy("test");
    setNote("");
    try {
      if (isMock()) setNote("Test sent. It shows in a few seconds.");
      else {
        const r = await sendTestPush();
        setNote(!r.sent ? "The test did not go out. Try again." : r.channel === "push" ? "Test sent. It shows in a few seconds." : "Test sent by email.");
      }
    } catch (e) {
      // POST /api/push/test's own 429 is a note line with its message (§8.19).
      if (e instanceof ApiFailure && e.body?.code === "limit_reached") setNote(e.body.message);
      else setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };

  let pushCtl: ComponentChildren;
  if (push === "unsupported") pushCtl = <p class="muted se-say">{PUSH_INSTALL}</p>;
  else if (push === "blocked") pushCtl = <p class="muted se-say">Notifications are blocked for this site. Allow them in the browser's site settings, then come back.</p>;
  else if (push === "off")
    pushCtl = (
      <Button disabled={waiting} kind="s" busy={busy === "on" ? "Turning on" : null} onClick={() => void turnOn()}>
        Turn on notifications
      </Button>
    );
  else
    pushCtl = (
      <div class="se-btns">
        <Button kind="s" busy={busy === "test" ? "Sending" : null} disabled={waiting || !!busy && busy !== "test"} onClick={() => void test()}>
          Send a test
        </Button>
        <Button kind="q" busy={busy === "off" ? "Turning off" : null} disabled={waiting || !!busy && busy !== "off"} onClick={() => void turnOff()}>
          Turn off
        </Button>
      </div>
    );

  return (
    <section class="tile pd se-grp" aria-labelledby="se-rem">
      <p class="mono" id="se-rem">
        Reminders
      </p>
      <div class="se-rows">
        <Row label="Morning plan" id="se-morning" error={errs.notify_morning}>
          <Input id="se-morning" type="time" class="se-time" value={morning} onValue={setMorning} onChange={(e) => time((e.currentTarget as HTMLInputElement).value, "notify_morning")} />
        </Row>
        <Row label="Evening review" id="se-evening" error={errs.notify_evening}>
          <Input id="se-evening" type="time" class="se-time" value={evening} onValue={setEvening} onChange={(e) => time((e.currentTarget as HTMLInputElement).value, "notify_evening")} />
        </Row>
        <div class="se-row">
          <Toggle label="Streak at risk" id="se-streak" checked={p.notify_streak_risk} onChange={(v) => void save("reminders", { notify_streak_risk: v })} />
        </div>
        <div class="se-row">
          <Toggle label="Weekly plan ready" id="se-plan" checked={p.notify_plan_ready} onChange={(v) => void save("reminders", { notify_plan_ready: v })} />
        </div>
        <Row label={push === "on" ? "Notifications · on" : "Notifications"}>{pushCtl}</Row>
      </div>
      <Note text={note} />
    </section>
  );
}

function AccountGroup() {
  const { waiting } = useWait();
  const [sheet, setSheet] = useState<"password" | "delete" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNote("");
    try {
      await fn();
    } catch (e) {
      setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section class="tile pd se-grp" aria-labelledby="se-acc">
      <p class="mono" id="se-acc">
        Account
      </p>
      <div class="se-rows">
        <Row label="Password">
          <Button kind="s" onClick={() => setSheet("password")}>
            Set a password
          </Button>
        </Row>
        <Row label="Devices">
          <Button
            kind="s"
            busy={busy === "one" ? "Signing out" : null}
            disabled={waiting || !!busy && busy !== "one"}
            onClick={() =>
              void run("one", async () => {
                await signOut();
                navigate("/");
              })
            }
          >
            Sign out
          </Button>
          <Button
            kind="s"
            busy={busy === "out" ? "Signing out" : null}
            disabled={waiting || !!busy && busy !== "out"}
            onClick={() =>
              void run("out", async () => {
                await signOutEverywhere();
                passNote("Signed out on every device.");
                navigate("/signin");
              })
            }
          >
            Sign out everywhere
          </Button>
        </Row>
        <Row label="Your data">
          <Button
            kind="s"
            busy={busy === "export" ? "Exporting" : null}
            disabled={waiting || !!busy && busy !== "export"}
            onClick={() =>
              void run("export", async () => {
                await exportData();
                setNote("Your data is downloading.");
              })
            }
          >
            Export my data
          </Button>
        </Row>
        <Row label="Account">
          <Button kind="s" disabled={!!busy} onClick={() => setSheet("delete")}>
            Delete my account
          </Button>
        </Row>
      </div>
      <Note text={note} />
      {sheet === "password" && (
        <PasswordSheet
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            setNote("Password saved. Use it with your email to sign in.");
          }}
        />
      )}
      {sheet === "delete" && (
        <DeleteAccount
          onCancel={() => setSheet(null)}
          onFail={(ui) => {
            setSheet(null);
            setNote(actionNote(ui));
          }}
        />
      )}
    </section>
  );
}

function DeleteAccount({ onCancel, onFail }: { onCancel: () => void; onFail: (ui: Failure) => void }) {
  const { waiting } = useWait();
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await deleteAccount();
      navigate("/");
    } catch (e) {
      setBusy(false);
      onFail(failureOf(e));
    }
  };
  return (
    <ConfirmDialog
      open
      typed
      title="Delete my account"
      sentence="Your plan, your history, your photos and your friends list are removed for good. This cannot be undone."
      onCancel={onCancel}
      onConfirm={() => void confirm()}
      busy={busy ? "Deleting" : null}
    />
  );
}

function PasswordSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { waiting } = useWait();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const save = async () => {
    if (pw.length < 8) {
      setErr("Use at least 8 characters.");
      return;
    }
    setBusy(true);
    setErr(null);
    setNote("");
    try {
      await setPassword(pw);
      onSaved();
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") setErr(ui.fields.password ?? Object.values(ui.fields)[0] ?? "");
      else setNote(actionNote(ui));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label="Account"
      title="Set a password"
      actions={
        <Button disabled={waiting} kind="p" busy={busy ? "Saving" : null} onClick={() => void save()}>
          Save password
        </Button>
      }
    >
      <p class="muted">A password lets you sign in without a link, for example in the home-screen app.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="New password" id="se-pw" error={err} help="At least 8 characters.">
          <Input id="se-pw" type="password" value={pw} onValue={setPw} autoComplete="new-password" minLength={8} maxLength={200} invalid={!!err} />
        </Field>
      </form>
      <Note text={note} />
    </Sheet>
  );
}
