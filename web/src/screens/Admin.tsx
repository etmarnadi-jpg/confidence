// 10.23 Admin `/admin` (§1.12, §8.28). The admin's own session: for anyone else
// GET /api/admin/overview answers 403 and this screen is the 404 screen (§1.4).
// Plain and small:
// - Facts row: Sign-ups, Scans today, Coach messages today, Spark ONLINE / OFFLINE
//   (ONLINE, green, only when both models are online).
// - Key-values: photo storage (R10) and the model calls of the last 24 hours.
// - "Sign-ups": the newest users, User | Joined | Last seen | XP.
// - "Invites": the invite-only toggle, Secondary "New code" (a sheet: uses, Primary
//   "Make code"), and the codes table Code | Owner | Uses | Expires.
import { useState } from "preact/hooks";
import { failureOf } from "../api";
import { Button } from "../components/Button";
import { Fact, Facts } from "../components/Fact";
import { KeyValues } from "../components/KeyValues";
import { Mono } from "../components/Mono";
import { Note } from "../components/Note";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk } from "../components/StateTile";
import { Stepper } from "../components/Stepper";
import { Table } from "../components/Table";
import { Toggle } from "../components/Toggle";
import { loadAdmin, loadInvites, makeInvite, setInviteOnly, sparkOnline, type AdminData } from "../data/admin";
import type { AdminInvite } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { actionNote } from "./Friends";
import { NotFound } from "./NotFound";
import { dayLabel } from "./Today";
import "../components/Fact.css";
import "../components/KeyValues.css";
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

/** A new install (`?state=empty`): no users, no codes, nothing today. */
const EMPTY: AdminData = {
  overview: {
    users: 0,
    signups_7d: 0,
    active_today: 0,
    scans_today: 0,
    chat_today: 0,
    model_calls_24h: { ok: 0, failed: 0, p50_ms: null },
    text_model: "online",
    vision_model: "online",
    invite_only: true,
    storage: { photos_mb: 0, photos_count: 0, users_with_photos: 0, budget_mb: 400 },
  },
  users: [],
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
  const { view, retry } = useData<AdminData>("admin", (signal) => loadAdmin(signal), search);
  const online = useOnline();
  const forbidden = view.status === "failed" && view.ui.kind === "notfound";
  useTitle(forbidden ? "Not found" : "Admin");
  // A normal user's 403 (§1.4): the 404 screen, not the app shell.
  if (forbidden) return <NotFound />;
  return (
    <AppShell area="" note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}>
      <div class="sh">
        <h1 class="h2">Admin</h1>
        <p>Sign-ups, usage, the Spark and invite codes.</p>
      </div>
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={EMPTY}>
        {(d) => <AdminView first={d} />}
      </DataView>
    </AppShell>
  );
}

function AdminView({ first }: { first: AdminData }) {
  const { waiting } = useWait();
  const [d, setD] = useState<AdminData>(first);
  const [inviteOnly, setOnly] = useState(first.overview.invite_only);
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState("");
  const o = d.overview;
  const up = sparkOnline(o);
  const toggle = async (v: boolean) => {
    setNote("");
    setOnly(v);
    try {
      setOnly(await setInviteOnly(v));
      setNote(v ? "Invite only is on. New people need a code." : "Invite only is off. Anyone can sign up.");
    } catch (e) {
      setOnly(!v);
      setNote(actionNote(failureOf(e)));
    }
  };
  const calls = o.model_calls_24h;
  return (
    <>
      <Facts>
        <Fact value={num(o.users)} caption={`sign-ups, ${num(o.signups_7d)} this week`} />
        <Fact value={num(o.scans_today)} caption="scans today" />
        <Fact value={num(o.chat_today)} caption="coach messages today" />
        <Fact value={<span class={up ? "ad-on" : undefined}>{up ? "ONLINE" : "OFFLINE"}</span>} caption="the Spark, both models" />
      </Facts>
      <KeyValues
        items={[
          { label: `Photo storage · of ${num(o.storage.budget_mb)} MB`, value: `${o.storage.photos_mb} MB` },
          { label: `Photos · ${num(o.storage.users_with_photos)} ${o.storage.users_with_photos === 1 ? "user" : "users"}`, value: num(o.storage.photos_count) },
          { label: "Model calls failed · 24 h", value: `${num(calls.failed)} of ${num(calls.ok + calls.failed)}` },
          { label: "Median model time", value: calls.p50_ms === null ? "—" : `${(calls.p50_ms / 1000).toFixed(1)} s` },
        ]}
      />

      <section aria-labelledby="su-h">
        <SectionHead id="su-h" title="Sign-ups" sub={`${num(o.active_today)} active today. Newest first.`} />
        <div class="tile tw ad-users">
          {d.users.length === 0 ? (
            <div class="td-empty">
              <p class="h2">No sign-ups yet</p>
              <p class="muted">New accounts show here, newest first.</p>
            </div>
          ) : (
            <Table
              caption="Sign-ups"
              cols={[
                { label: "User", cls: "t" },
                { label: "Joined", cls: "n" },
                { label: "Last seen", cls: "n", min: true },
                { label: "XP", cls: "n" },
              ]}
              rows={d.users.map((u) => ({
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
                  localDay(u.last_seen_at),
                  num(u.xp),
                ],
              }))}
            />
          )}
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

function NewCode({ onClose, onMade }: { onClose: () => void; onMade: (i: AdminInvite, list: AdminInvite[]) => void }) {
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
      setNote(actionNote(failureOf(e)));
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
