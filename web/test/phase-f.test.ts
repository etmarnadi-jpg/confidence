import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiFailure } from "../src/api.ts";
import { addFriendWith, addNote, readAdd } from "../src/data/friends.ts";
import { endsOn, leader, outcome } from "../src/data/challenges.ts";
import { sparkOnline } from "../src/data/admin.ts";
import { initials } from "../src/data/you.ts";
import { exportName } from "../src/data/settings.ts";
import { cropBox } from "../src/lib/avatar.ts";
import { keyBytes } from "../src/lib/push.ts";
import { play, resetSound, setMuted, soundHooks, TONES, unlock } from "../src/lib/sound.ts";
import type { Challenge } from "../src/data/types.ts";

test("Add field (§8.9): what the text reads as", () => {
  assert.deepEqual(readAdd("Sam_4821"), { username: "sam_4821", code: null });
  assert.deepEqual(readAdd("t3m4d25s"), { username: "t3m4d25s", code: "T3M4D25S" });
  assert.deepEqual(readAdd("FRIENDS-20"), { username: null, code: "FRIENDS-20" });
  assert.deepEqual(readAdd("@leo_0907"), { username: "leo_0907", code: null });
  assert.deepEqual(readAdd("x"), { username: null, code: null });
});

type Call = { path: string; body: unknown };
function poster(answers: Record<string, () => unknown>, calls: Call[]) {
  return async <T>(path: string, body: unknown): Promise<T> => {
    calls.push({ path, body });
    return answers[path]!() as T;
  };
}
const notFound = () => {
  throw new ApiFailure({ kind: "note", text: "No one by that name or code." }, 404, { code: "not_found", message: "No one by that name or code." });
};

test("Add field (§8.9): a username is a request; a code nobody has as a username is redeemed", async () => {
  let calls: Call[] = [];
  const r1 = await addFriendWith("sam_4821", poster({ "/api/friends/request": () => ({ status: "pending", friend: { username: "sam_4821" } }) }, calls));
  assert.deepEqual(calls.map((c) => c.path), ["/api/friends/request"]);
  assert.equal(addNote(r1), "Request sent.");

  calls = [];
  const r2 = await addFriendWith("t3m4d25s", poster({ "/api/friends/request": notFound, "/api/invite/redeem": () => ({ friend: { username: "sam_4821" } }) }, calls));
  assert.deepEqual(calls, [
    { path: "/api/friends/request", body: { username: "t3m4d25s" } },
    { path: "/api/invite/redeem", body: { code: "T3M4D25S" } },
  ]);
  assert.equal(addNote(r2), "You and sam_4821 are friends.");

  calls = [];
  await addFriendWith("FRIENDS-20", poster({ "/api/invite/redeem": () => ({ friend: { username: "priya_2210" } }) }, calls));
  assert.deepEqual(calls.map((c) => c.path), ["/api/invite/redeem"]);

  // A username-only text that nobody has: the 404 is the answer (no redeem).
  calls = [];
  await assert.rejects(addFriendWith("no_such_person_here", poster({ "/api/friends/request": notFound }, calls)));
  assert.deepEqual(calls.map((c) => c.path), ["/api/friends/request"]);

  // Asking someone who already asked me makes us friends.
  const r3 = await addFriendWith("theo_1204", poster({ "/api/friends/request": () => ({ status: "accepted", friend: { username: "theo_1204" } }) }, []));
  assert.equal(addNote(r3), "You and theo_1204 are friends.");
});

const ch = (p: Partial<Challenge>): Challenge =>
  ({ id: "c", quest_key: "tasks_10", title: "10 tasks done", metric: "tasks", target: 10, week_start: "2026-09-21", status: "active", direction: "sent", me: { progress: 3 }, opponent: { id: "o", username: "leo", progress: 5 }, winner: null, xp_awarded: 0, settled_at: null, created_at: "", ...p }) as Challenge;

test("Challenges (§8.10): Ends is the week's Sunday; Won / Lost; the leader", () => {
  assert.equal(endsOn("2026-09-21"), "Sun 27 Sep");
  assert.equal(endsOn("2026-09-28"), "Sun 4 Oct");
  assert.equal(endsOn("2026-12-28"), "Sun 3 Jan");
  // BH-02: winner is "me" | "opponent" | "tie" | null, from the reader's side.
  assert.equal(outcome(ch({ status: "done", winner: "me" })), "Won");
  assert.equal(outcome(ch({ status: "done", winner: "opponent" })), "Lost");
  assert.equal(outcome(ch({ status: "done", winner: "tie" })), null);
  assert.equal(outcome(ch({ status: "done", winner: null })), null);
  assert.equal(outcome(ch({ status: "active", winner: null })), null);
  assert.equal(outcome(ch({ status: "declined" })), null);
  assert.equal(leader(ch({})), "them");
  assert.equal(leader(ch({ me: { progress: 5 } })), null);
});

test("Admin (§8.28): ONLINE only when both models are online", () => {
  assert.equal(sparkOnline({ text_model: "online", vision_model: "online" }), true);
  assert.equal(sparkOnline({ text_model: "online", vision_model: "offline" }), false);
  assert.equal(sparkOnline({ text_model: "offline", vision_model: "online" }), false);
});

test("You: initials, export file name", () => {
  assert.equal(initials("Sam Lee", "sam_4821"), "SL");
  assert.equal(initials(null, "sam_4821"), "S");
  assert.equal(initials("  ", null), "—");
  assert.equal(exportName(new Date(2026, 8, 3)), "confidence-export-2026-09-03.json");
});

test("Avatar (§1.6): the centred square", () => {
  assert.deepEqual(cropBox(1024, 768), { sx: 128, sy: 0, side: 768 });
  assert.deepEqual(cropBox(600, 900), { sx: 0, sy: 150, side: 600 });
  assert.deepEqual(cropBox(256, 256), { sx: 0, sy: 0, side: 256 });
});

test("Push: the VAPID key as bytes", () => {
  const b = keyBytes("BAEC_w");
  assert.deepEqual([...b], [4, 1, 2, 255]);
});

function fakeAudio() {
  const made = { contexts: 0, oscillators: 0, resumed: 0 };
  soundHooks.make = () => {
    made.contexts++;
    return {
      state: "suspended",
      currentTime: 0,
      destination: {},
      resume: async () => {
        made.resumed++;
      },
      createOscillator: () => {
        made.oscillators++;
        return { type: "", frequency: { setValueAtTime: () => undefined }, connect: () => undefined, start: () => undefined, stop: () => undefined };
      },
      createGain: () => ({ gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: () => undefined }),
    };
  };
  return made;
}

test("Sounds (§1.10): one shared context, two tones, silent when muted", () => {
  resetSound();
  const made = fakeAudio();
  unlock();
  assert.equal(made.contexts, 1);
  assert.equal(made.resumed, 1);
  assert.equal(play("done"), true);
  assert.equal(made.oscillators, TONES.done.length);
  assert.equal(play("level"), true);
  assert.equal(made.oscillators, TONES.done.length + TONES.level.length);
  assert.equal(made.contexts, 1);
  setMuted(true);
  assert.equal(play("done"), false);
  assert.equal(play("level"), false);
  assert.equal(made.oscillators, TONES.done.length + TONES.level.length);
  setMuted(false);
  assert.equal(play("done"), true);
  resetSound();
});
