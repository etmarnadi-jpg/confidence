// 10.20 Friends `/app/you/friends` (§8.9, §8.17). A You-area screen.
// - Add row: input "Username or code" + Primary "Add". A username is sent as a
//   friend request ("Request sent."); a code (or a code-shaped text no user has as
//   a username) is redeemed at once ("You and Sam are friends.").
// - "This week": the leaderboard # | Name | Rank | XP with the you-row and the YOU
//   tag; strip FRIENDS / TOP 100 (the TOP 100 has no ids: the you-row is the row
//   with my username). Tapping a friend opens their sheet (remove, challenge).
// - "Requests": asked of me (Secondary "Accept", Quiet "Decline") and asked by me
//   (Quiet "Cancel").
import { useEffect, useState } from "preact/hooks";
import { failureOf, type Failure } from "../api";
import { Button } from "../components/Button";
import { Field, Input } from "../components/Field";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { SectionHead } from "../components/SectionHead";
import { Sheet } from "../components/Sheet";
import { Sk, StateTile } from "../components/StateTile";
import { Strip } from "../components/Strip";
import { Table, type Group } from "../components/Table";
import { Tag } from "../components/Tag";
import { acceptFriend, addFriend, addNote, declineFriend, loadFriends, removeFriend, type FriendsData } from "../data/friends";
import type { Friend } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { dayLabel } from "./Today";
import "./Friends.css";
import { useWait } from "../lib/wait";

/** The note for a failed action (§1.4). */
export function actionNote(ui: Failure): string {
  if (ui.kind === "note" || ui.kind === "fields") return ui.text;
  if (ui.kind === "offline") return "Connect to the internet to load this.";
  if (ui.kind === "error") return ui.text ?? "That did not work. Try again.";
  return "";
}

function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dayLabel(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
}

const skeleton = (
  <div class="sk-set">
    <Sk w="120px" h={12} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
    <Sk w="100%" h={40} />
  </div>
);

/** A new user's Friends (`?state=empty`): only me on the board, no requests. */
const EMPTY: FriendsData = {
  list: { friends: [], pending_in: [], pending_out: [], blocked: [] },
  board: { week_start: "", items: [] },
  top: { items: [] },
  myName: null,
};

export function Friends({ search }: { search: string }) {
  useTitle("Friends");
  const [bump, setBump] = useState(0);
  const { view, retry } = useData<FriendsData>("friends", (signal) => loadFriends(signal), search);
  const online = useOnline();
  return (
    <AppShell area="/app/you" note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}>
      <AddRow onAdded={() => setBump((n) => n + 1)} />
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={EMPTY}>
        {(d) => <FriendsView first={d} bump={bump} />}
      </DataView>
    </AppShell>
  );
}

function AddRow({ onAdded }: { onAdded: () => void }) {
  const { waiting } = useWait();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    if (!text.trim()) {
      setErr("Type a username or an invite code.");
      return;
    }
    setBusy(true);
    setNote("");
    setErr(null);
    try {
      const r = await addFriend(text);
      setNote(addNote(r));
      setText("");
      onAdded();
    } catch (e) {
      const ui = failureOf(e);
      if (ui.kind === "fields") setErr(Object.values(ui.fields)[0] ?? "");
      else setNote(actionNote(ui));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section class="tile pd fr-top">
      <p class="mono">You</p>
      <h1 class="h2">Friends</h1>
      <p class="muted read">Add a friend by their username, or by the invite code on their You page.</p>
      <form
        class="fr-form"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Field label="Username or code" id="fr-add" error={err}>
          <Input id="fr-add" value={text} onValue={setText} autoComplete="off" autoCapitalize="none" spellcheck={false} maxLength={40} invalid={!!err} />
        </Field>
        <Button kind="p" type="submit" disabled={waiting} busy={busy ? "Adding" : null}>
          Add
        </Button>
      </form>
      <Note text={note} />
    </section>
  );
}

type Board = "friends" | "top";

/** The loaded view. It reloads its data in place (no Loading tile) after a change. */
function FriendsView({ first, bump }: { first: FriendsData; bump: number }) {
  const { waiting } = useWait();
  const [d, setD] = useState<FriendsData>(first);
  const reload = () => {
    loadFriends(new AbortController().signal).then(setD, () => undefined);
  };
  useEffect(() => {
    if (bump > 0) reload();
  }, [bump]);
  const [board, setBoard] = useState<Board>("friends");
  const [open, setOpen] = useState<Friend | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const byId = new Map(d.list.friends.map((f) => [f.id, f]));
  const noFriends = d.list.friends.length === 0;

  const act = async (id: string, fn: () => Promise<void>, done: string) => {
    setBusy(id);
    setNote("");
    try {
      await fn();
      setNote(done);
      reload();
    } catch (e) {
      setNote(actionNote(failureOf(e)));
    } finally {
      setBusy(null);
    }
  };

  const rows =
    board === "friends"
      ? d.board.items.map((r) => ({
          key: r.id,
          cls: r.me ? "you" : undefined,
          onClick: !r.me && byId.has(r.id) ? () => setOpen(byId.get(r.id)!) : undefined,
          label: r.me ? undefined : `${r.username ?? "—"}, ${r.rank_name}, ${num(r.xp_week)} XP`,
          cells: [
            String(r.position).padStart(2, "0"),
            <span>
              {r.username ?? "—"}
              {r.me && <Tag word="YOU" />}
            </span>,
            r.rank_name,
            num(r.xp_week),
          ],
        }))
      : d.top.items.map((r, i) => {
          const mine = !!d.myName && r.username === d.myName;
          return {
            key: `${i}-${r.username ?? ""}`,
            cls: mine ? "you" : undefined,
            cells: [
              String(i + 1).padStart(2, "0"),
              <span>
                {r.username ?? "—"}
                {mine && <Tag word="YOU" />}
              </span>,
              r.rank_name,
              num(r.xp),
            ],
          };
        });

  const requests: Group[] = [];
  if (d.list.pending_in.length)
    requests.push({
      label: "Asked you",
      rows: d.list.pending_in.map((r) => ({
        key: `in-${r.id}`,
        cells: [
          { v: r.username ?? "—", cls: "t" },
          localDay(r.requested_at),
          <span class="fr-acts">
            <Button kind="s" busy={busy === r.id ? "Adding" : null} disabled={waiting || !!busy && busy !== r.id} onClick={() => act(r.id, () => acceptFriend(r.id), `You and ${r.username ?? "—"} are friends.`)}>
              Accept
            </Button>
            <Button kind="q" disabled={waiting || !!busy} onClick={() => act(r.id, () => declineFriend(r.id), "Request declined.")}>
              Decline
            </Button>
          </span>,
        ],
      })),
    });
  if (d.list.pending_out.length)
    requests.push({
      label: "You asked",
      rows: d.list.pending_out.map((r) => ({
        key: `out-${r.id}`,
        cells: [
          { v: r.username ?? "—", cls: "t" },
          localDay(r.requested_at),
          <span class="fr-acts">
            <Button kind="q" busy={busy === r.id ? "Cancelling" : null} disabled={waiting || !!busy && busy !== r.id} onClick={() => act(r.id, () => removeFriend(r.id), "Request cancelled.")}>
              Cancel
            </Button>
          </span>,
        ],
      })),
    });

  return (
    <>
      <section aria-labelledby="board-h">
        <SectionHead id="board-h" title={board === "friends" ? "This week" : "All time"} sub={board === "friends" ? "You and your friends, by XP this week." : "Everyone, by all-time XP. Top 100."} />
        <div class="fr-strip">
          <Strip
            label="Leaderboard"
            value={board}
            onChange={(v) => setBoard(v as Board)}
            options={[
              { value: "friends", label: "Friends" },
              { value: "top", label: "Top 100" },
            ]}
          />
        </div>
        {board === "friends" && noFriends ? (
          <StateTile
            kind="empty"
            empty={{
              label: "No friends yet",
              title: "Add your first friend.",
              text: "Type their username or their invite code above. Yours is on the You page.",
              action: (
                <Button kind="s" href="/app/you">
                  Your invite code
                </Button>
              ),
            }}
          />
        ) : board === "top" && rows.length === 0 ? (
          <StateTile kind="empty" empty={{ label: "Top 100", title: "No one yet.", text: "The board fills as people earn XP." }} />
        ) : (
          <div class="tile tw fr-board">
            <Table
              caption={board === "friends" ? "Friends this week" : "Top 100"}
              fixed
              cols={[
                { label: "#", cls: "n" },
                { label: "Name", cls: "k" },
                { label: "Rank", cls: "n" },
                { label: "XP", cls: "n" },
              ]}
              rows={rows}
            />
          </div>
        )}
        <Note text={note} />
      </section>

      {requests.length > 0 && (
        <section aria-labelledby="req-h">
          <SectionHead id="req-h" title="Requests" sub="Friends see each other's week and can challenge each other." />
          <div class="tile tw fr-req">
            <Table
              caption="Requests"
              cols={[
                { label: "Name", cls: "t" },
                { label: "Asked", cls: "n", min: true },
                { label: "Answer", hide: true },
              ]}
              groups={requests}
            />
          </div>
        </section>
      )}

      {open && (
        <FriendSheet
          f={open}
          onClose={() => setOpen(null)}
          onRemoved={() => {
            setOpen(null);
            setNote(`${open.username ?? "—"} is no longer a friend.`);
            reload();
          }}
        />
      )}
    </>
  );
}

function FriendSheet({ f, onClose, onRemoved }: { f: Friend; onClose: () => void; onRemoved: () => void }) {
  const { waiting } = useWait();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const remove = async () => {
    setBusy(true);
    setNote("");
    try {
      await removeFriend(f.id);
      onRemoved();
    } catch (e) {
      setNote(actionNote(failureOf(e)));
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      label={`Friend · ${f.rank_name}`}
      title={f.username ?? "—"}
      actions={
        confirm ? (
          <>
            <Button kind="s" disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button disabled={waiting} kind="s" busy={busy ? "Removing" : null} onClick={remove}>
              Remove
            </Button>
          </>
        ) : (
          <>
            <Button disabled={waiting} kind="s" onClick={() => setConfirm(true)}>
              Remove friend
            </Button>
            <Button kind="p" href={`/app/you/challenges?to=${encodeURIComponent(f.id)}`}>
              Challenge
            </Button>
          </>
        )
      }
    >
      {confirm ? (
        <p class="muted">You stop seeing each other's week. You can add each other again later.</p>
      ) : (
        <KeyValues
          items={[
            { label: "XP this week", value: num(f.xp_week) },
            { label: "Friends since", value: localDay(f.since) },
          ]}
        />
      )}
      <Note text={note} />
    </Sheet>
  );
}
