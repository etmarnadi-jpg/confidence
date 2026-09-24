// 10.23 Admin `/admin` (§1.12, §8.28) and the owner dashboard (8.37,
// DASHBOARD-SPEC-2026-09-24). It opens with an admin's own session or with the owner
// password's `adm` cookie. Without either (signed out, or a normal user's session),
// ONE tile: mono label "OWNER", H2 "Dashboard", a password input "Password", Primary
// "Open dashboard"; a wrong password shows "Check: That password is wrong." under the
// input. The shell does not read the profile here (no session is needed).
// The dashboard, from existing components only:
// - Header right: Quiet "Lock" (POST /api/admin/lock, then the lock tile).
// - Facts (6.9), 4 across, 2 on phones: Users, New this week, Active today, Spark
//   ONLINE / OFFLINE (§8.28); second row: Active this week, Scans today, Coach
//   messages today, Photo storage.
// - "Users" / "Everyone who signed up. Newest first.": Username | Joined | Last active |
//   XP | Tasks 7d | Workouts 7d | Scans 7d | Focus 7d (null username "—", the email in
//   mono muted under it); the optional columns hide at 560px (Username, Last active and
//   XP stay). 100 a page, Quiet "Show more".
// - "Invites": the invite-only toggle, Secondary "New code" (a sheet: uses, Primary
//   "Make code"), and the codes table Code | Owner | Uses | Expires.
import { useState } from "preact/hooks";
import { ApiFailure, failureOf } from "../api";
import { Button } from "../components/Button";
import { Fact, Facts } from "../components/Fact";
import { Field, Input } from "../components/Field";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk, StateTile } from "../components/StateTile";
import { Stepper } from "../components/Stepper";
import { Table } from "../components/Table";
import { Toggle } from "../components/Toggle";
import { isLocked, loadAdmin, loadInvites, lock, makeInvite, moreUsers, setInviteOnly, sparkOnline, unlock, type AdminData, type AdminLoad } from "../data/admin";
import type { AdminInvite, AdminUser } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { clean, num } from "../text";
import { actionNote } from "./Friends";
import { dayLabel } from "./Today";
import "../components/Fact.css";
import "./Today.css";
import "./Settings.css";
import "./Admin.css";
import { useWait } from "../lib/wait";

function localDay(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dayLabel(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
}

/** A failed dashboard action: its sentence (the server's own for a 4xx), or "" when it means locked. */
function adminNote(e: unknown): string {
  const ui = failureOf(e);
  if (isLocked(ui)) return "";
  if (e instanceof ApiFailure && ui.kind === "error" && e.status >= 400 && e.status < 500 && e.body?.message) return clean(e.body.message);
  return actionNote(ui);
}

/** A new install (`?state=empty`): no users, no codes, nothing today. */
const EMPTY: AdminLoad = {
  locked: false,
  overview: {
    users: 0,
    users_total: 0,
    signups_7d: 0,
    new_week: 0,
    active_today: 0,
    active_week: 0,
    scans_today: 0,
    chat_today: 0,
    model_calls_24h: { ok: 0, failed: 0, p50_ms: null },
    text_model: "online",
    vision_model: "online",
    invite_only: true,
    storage: { photos_mb: 0, photos_count: 0, users_with_photos: 0, budget_mb: 400 },
  },
  users: [],
  next_cursor: null,
  invites: [],
};

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="30%" h={44} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

export function Admin({ search }: { search: string }) {
  const { view, retry } = useData<AdminLoad>("admin", (signal) => loadAdmin(signal), search);
  const online = useOnline();
  // Set by Lock (true) and by an action that found the cookie gone; null = what the load said.
  const [lockedNow, setLockedNow] = useState<boolean | null>(null);
  const loadedLocked = view.status === "ready" && view.data.locked;
  const locked = lockedNow ?? loadedLocked;
  const open = !locked && (view.status === "ready" || view.status === "forced");
  const [lockNote, setLockNote] = useState("");
  useTitle(locked ? "Dashboard" : "Admin");
  const doLock = async () => {
    setLockNote("");
    try {
      await lock();
      setLockedNow(true);
    } catch (e) {
      setLockNote(adminNote(e) || "That did not work. Try again.");
    }
  };
  return (
    <AppShell
      area=""
      prime={false}
      action={
        open ? (
          <Button kind="q" onClick={() => void doLock()}>
            Lock
          </Button>
        ) : null
      }
      note={view.status === "ready" && !locked && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}
    >
      {locked ? (
        <LockTile
          onOpen={() => {
            setLockedNow(null);
            retry();
          }}
        />
      ) : view.status === "loading" ? (
        <StateTile kind="loading" skeleton={skeleton} />
      ) : (
        <>
          <div class="sh">
            <h1 class="h2">Admin</h1>
            <p>Users, usage, the Spark and invite codes.</p>
          </div>
          <Note text={lockNote} />
          <DataView view={view} retry={retry} skeleton={skeleton} emptyData={EMPTY}>
            {(d) => (d.locked ? null : <AdminView first={d} onLocked={() => setLockedNow(true)} />)}
          </DataView>
        </>
      )}
    </AppShell>
  );
}

/** 8.37: the one tile shown without access. */
function LockTile({ onOpen }: { onOpen: () => void }) {
  const { waiting } = useWait();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const submit = async () => {
    setBusy(true);
    setErr(null);
    setNote("");
    try {
      await unlock(pw);
      setPw("");
      onOpen();
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "signed_out") setErr("That password is wrong.");
      else if (ui.kind === "fields") setErr(ui.fields.password ?? ui.text.replace(/^Check: /, ""));
      else setNote(adminNote(e) || "That did not work. Try again.");
      setBusy(false);
    }
  };
  return (
    <div class="tile ph ad-lock">
      <Mono>Owner</Mono>
      <h1 class="h2">Dashboard</h1>
      <form
        class="ad-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (pw && !busy && !waiting) void submit();
        }}
      >
        <Field label="Password" id="ad-pw" error={err}>
          <Input id="ad-pw" type="password" autoComplete="current-password" value={pw} onValue={setPw} invalid={!!err} />
        </Field>
        <div class="cta">
          <Button kind="p" type="submit" disabled={!pw || waiting} busy={busy ? "Checking" : null}>
            Open dashboard
          </Button>
        </div>
        <Note text={note} />
      </form>
    </div>
  );
}

function userRows(users: AdminUser[]) {
  return users.map((u) => ({
    key: u.id,
    cells: [
      {
        v: (
          <span class="ad-user">
            <span>{u.username ?? "—"}</span>
            <span class="data muted">{u.email}</span>
          </span>
        ),
        cls: "t",
      },
      localDay(u.created_at),
      localDay(u.last_active),
      num(u.xp),
      num(u.tasks_7d),
      num(u.workouts_7d),
      num(u.scans_7d),
      num(u.focus_7d),
    ],
  }));
}

function AdminView({ first, onLocked }: { first: AdminData; onLocked: () => void }) {
  const [d, setD] = useState<AdminData>(first);
  const [inviteOnly, setOnly] = useState(first.overview.invite_only);
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState("");
  const [more, setMore] = useState(false);
  const [usersNote, setUsersNote] = useState("");
  const o = d.overview;
  const up = sparkOnline(o);
  const failed = (e: unknown, set: (s: string) => void) => {
    if (isLocked(failureOf(e))) return onLocked();
    set(adminNote(e));
  };
  const toggle = async (v: boolean) => {
    setNote("");
    setOnly(v);
    try {
      setOnly(await setInviteOnly(v));
      setNote(v ? "Invite only is on. New people need a code." : "Invite only is off. Anyone can sign up.");
    } catch (e) {
      setOnly(!v);
      failed(e, setNote);
    }
  };
  const showMore = async () => {
    if (!d.next_cursor) return;
    setMore(true);
    setUsersNote("");
    try {
      const r = await moreUsers(d.next_cursor);
      setD((x) => ({ ...x, users: [...x.users, ...r.items.filter((u) => !x.users.some((y) => y.id === u.id))], next_cursor: r.next_cursor }));
    } catch (e) {
      failed(e, setUsersNote);
    }
    setMore(false);
  };
  return (
    <>
      <div class="ad-facts">
        <Facts>
          <Fact value={num(o.users_total)} caption="users" />
          <Fact value={num(o.new_week)} caption="new this week" />
          <Fact value={num(o.active_today)} caption="active today" />
          <Fact value={<span class={up ? "ad-on" : undefined}>{up ? "ONLINE" : "OFFLINE"}</span>} caption="the Spark, both models" />
        </Facts>
        <Facts>
          <Fact value={num(o.active_week)} caption="active this week" />
          <Fact value={num(o.scans_today)} caption="scans today" />
          <Fact value={num(o.chat_today)} caption="coach messages today" />
          <Fact value={`${o.storage.photos_mb} MB`} caption={`photo storage, of ${num(o.storage.budget_mb)} MB`} />
        </Facts>
      </div>

      <section aria-labelledby="us-h">
        <SectionHead id="us-h" title="Users" sub="Everyone who signed up. Newest first." />
        <div class="tile tw ad-users">
          {d.users.length === 0 ? (
            <div class="td-empty">
              <p class="h2">No sign-ups yet</p>
              <p class="muted">New accounts show here, newest first.</p>
            </div>
          ) : (
            <Table
              caption="Users"
              class="ad-utab"
              cols={[
                { label: "Username", cls: "t" },
                { label: "Joined", cls: "n", min: true },
                { label: "Last active", cls: "n" },
                { label: "XP", cls: "n" },
                { label: "Tasks 7d", cls: "n", min: true },
                { label: "Workouts 7d", cls: "n", min: true },
                { label: "Scans 7d", cls: "n", min: true },
                { label: "Focus 7d", cls: "n", min: true },
              ]}
              rows={userRows(d.users)}
            />
          )}
          {d.next_cursor && (
            <div class="ad-more">
              <Button kind="q" busy={more ? "Loading" : null} onClick={() => void showMore()}>
                Show more
              </Button>
            </div>
          )}
          <Note text={usersNote} />
        </div>
      </section>

      <section aria-labelledby="inv-h">
        <SectionHead id="inv-h" title="Invites" sub="Codes let new people in while invite only is on." />
        <div class="row halves ad-inv">
          <div class="tile pd ad-ctl">
            <Mono>Sign-up</Mono>
            <div class="se-rows">
              <div class="se-row">
                <Toggle label="Invite only" id="ad-only" checked={inviteOnly} onChange={(v) => void toggle(v)} />
              </div>
            </div>
            <div>
              <Button kind="s" onClick={() => setSheet(true)}>
                New code
              </Button>
            </div>
            <Note text={note} />
          </div>
          <div class="tile tw">
            {d.invites.length === 0 ? (
              <div class="td-empty">
                <p class="h2">No codes yet</p>
                <p class="muted">Make one with New code.</p>
              </div>
            ) : (
              <Table
                caption="Invite codes"
                cols={[
                  { label: "Code", cls: "t" },
                  { label: "Owner", min: true },
                  { label: "Uses", cls: "n" },
                  { label: "Expires", cls: "n", min: true },
                ]}
                rows={d.invites.map((i) => ({
                  key: i.id,
                  cells: [
                    { v: i.code, cls: "t ad-code" },
                    i.owner_username ?? (i.owner_user_id ? "—" : "Admin"),
                    i.max_uses === null ? `${num(i.uses)} of any` : `${num(i.uses)} of ${num(i.max_uses)}`,
                    localDay(i.expires_at),
                  ],
                }))}
              />
            )}
          </div>
        </div>
      </section>

      {sheet && (
        <NewCode
          onClose={() => setSheet(false)}
          onLocked={onLocked}
          onMade={(inv, list) => {
            setSheet(false);
            setD((x) => ({ ...x, invites: list }));
            setNote(`New code ${inv.code}.`);
          }}
        />
      )}
    </>
  );
}

function NewCode({ onClose, onMade, onLocked }: { onClose: () => void; onMade: (i: AdminInvite, list: AdminInvite[]) => void; onLocked: () => void }) {
  const { waiting } = useWait();
  const [uses, setUses] = useState(20);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const make = async () => {
    setBusy(true);
    setNote("");
    try {
      const r = await makeInvite(uses);
      onMade(r.invite, await loadInvites());
    } catch (e) {
      if (isLocked(failureOf(e))) return onLocked();
      setNote(adminNote(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label="Invites"
      title="New code"
      actions={
        <Button disabled={waiting} kind="p" busy={busy ? "Making" : null} onClick={() => void make()}>
          Make code
        </Button>
      }
    >
      <p class="muted">The code works until it has been used this many times.</p>
      <div class="fl">
        <Mono as="span">Uses</Mono>
        <Stepper label="Uses" min={1} max={100} value={uses} onChange={setUses} />
      </div>
      <Note text={note} />
    </Sheet>
  );
}
