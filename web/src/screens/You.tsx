// 10.19 You `/app/you`. Header nav current: YOU; no header primary (§11).
// - Top row 7fr 5fr: left tile the 64x64 avatar (photo, or initials on --t3), the
//   name in H2, @username in mono muted, the rank mark and rank name; right tile
//   key-values Streak, XP, Badges, Friends.
// - Links as a list of tiles in the menu-sheet look (6.4): Ranks and badges, Stats,
//   Friends, Challenges, Settings (and Admin for an admin), each with a green index.
// - Invite tile: "YOUR INVITE CODE", the code in Stat small, Secondary "Copy link"
//   (note "Link copied.").
import { useState } from "preact/hooks";
import { Button } from "../components/Button";
import { KeyValues } from "../components/KeyValues";
import { Note } from "../components/Note";
import { RankMark } from "../components/RankMark";
import { Sk } from "../components/StateTile";
import type { YouData } from "../data/you";
import { loadYou } from "../data/you";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { DEV_SWITCHES } from "../data/mode";
import * as sample from "../mock";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { useOnline } from "../shell/online";
import { num } from "../text";
import { Avatar } from "./Avatar";
import "../components/KeyValues.css";
import "../components/MenuSheet.css";
import "./You.css";

const skeleton = (
  <div class="sk-set">
    <Sk w="64px" h={64} />
    <Sk w="40%" h={44} />
    <Sk w="140px" h={12} />
    <Sk w="200px" h={28} />
  </div>
);

/** A new user's You (`?state=empty`): no streak, no XP, no badges, no friends. */
function emptyYou(): YouData {
  const xp = sample.xpFor(0);
  return {
    me: { ...sample.me, user: { ...sample.me.user, is_admin: false } } as unknown as YouData["me"],
    profile: { ...sample.me.profile, name: "Sam", avatar_url: null } as unknown as YouData["profile"],
    xp,
    streak: { current: 0, longest: 0, last_active_date: null, freeze_available: true, freezes_used: 0 },
    badges: { earned: 0, total: sample.badges.total, items: [] },
    friends: { friends: [], pending_in: [], pending_out: [], blocked: [] },
    invite: { ...sample.invite, uses: 0 },
  };
}

export function You({ search }: { search: string }) {
  useTitle("You");
  const { view, retry } = useData<YouData>("you", (signal) => loadYou(signal), search);
  const online = useOnline();
  return (
    <AppShell area="/app/you" note={view.status === "ready" && !online ? <Note text="OFFLINE. SHOWING WHAT LOADED LAST." /> : null}>
      <DataView view={view} retry={retry} skeleton={skeleton} emptyData={DEV_SWITCHES ? emptyYou() : undefined}>
        {(d) => <YouView d={d} />}
      </DataView>
    </AppShell>
  );
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function YouView({ d }: { d: YouData }) {
  const [note, setNote] = useState("");
  const p = d.profile;
  const username = p.username ?? d.me.user.username ?? null;
  const name = p.name?.trim() || username || "—";
  const links: Array<[string, string]> = [
    ["/app/ranks", "Ranks and badges"],
    ["/app/stats", "Stats"],
    ["/app/you/friends", "Friends"],
    ["/app/you/challenges", "Challenges"],
    ["/app/you/settings", "Settings"],
  ];
  if (d.me.user.is_admin) links.push(["/admin", "Admin"]);
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  return (
    <>
      <section class="row split">
        <div class="tile pd yu-top">
          <div class="yu-id">
            <Avatar url={p.avatar_url} name={p.name} username={username} />
            <div class="yu-name">
              <h1 class="h2">{name}</h1>
              <p class="data muted">{username ? `@${username}` : "—"}</p>
            </div>
          </div>
          <RankMark level={d.xp.level} size={56} state="current" name={d.xp.rank_name} motto={d.xp.motto} />
        </div>
        <KeyValues
          items={[
            { label: "Streak", value: days(d.streak.current) },
            { label: "XP", value: num(d.xp.total) },
            { label: "Badges", value: `${d.badges.earned} of ${d.badges.total}` },
            { label: "Friends", value: num(d.friends.friends.length) },
          ]}
        />
      </section>

      <nav class="yu-links" aria-label="You">
        {links.map(([href, label], i) => (
          <a key={href} href={href}>
            {label}
            <span>{String(i + 1).padStart(2, "0")}</span>
          </a>
        ))}
      </nav>

      <section class="tile pd yu-inv" aria-labelledby="inv-h">
        <div class="yu-inv-code">
          <p class="mono" id="inv-h">
            Your invite code
          </p>
          <p class="stat-s">{d.invite.code}</p>
          <p class="mono yu-uses">
            {d.invite.uses} of {d.invite.max_uses} used
          </p>
        </div>
        <div class="yu-inv-act">
          <Button
            kind="s"
            onClick={async () => {
              setNote((await copy(d.invite.link)) ? "Link copied." : `Copy this link: ${d.invite.link}`);
            }}
          >
            Copy link
          </Button>
          <Note text={note} />
        </div>
      </section>
    </>
  );
}
