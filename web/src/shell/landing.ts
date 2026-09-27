// What `/` does with its query string (FULL-BUILD-SPEC §1.5):
// - `/?signed_in=1`: the Landing screen (screens/Landing.tsx) runs "save the plan".
//   The code screen (components/CodeStep.tsx) goes there after the right code. (Part A,
//   26 Sep 2026: the magic link and its `/?signed_in=0&error=` failure page are retired;
//   attic/sign-in-link-2026-09-26/.)
// - `/?invite=<CODE>`: kept as localStorage.pending_invite while the marketing page
//   stays; when the visitor is signed in, POST /api/invite/redeem and the note
//   "You and <username> are friends.", then pending_invite is cleared. Signed out (fix round
//   1, R1-14): "<Name> invited you. Take the quiz and you will be friends."
import { api, sessionHint } from "../api.ts";
import { probeMe } from "../data/onboarding.ts";
import { isMock } from "../data/mode.ts";
import { readInvite, writeInvite } from "../quiz.ts";

export type Landing = { signedIn: "1" | null; invite: string | null };

/**
 * Fix round 1 (R1-14): a signed-out visitor who opened a friend's link is told who sent it
 * (GET /api/auth/invite, no session). Null when the code does not work or cannot be read.
 */
export async function inviterNote(code: string): Promise<string | null> {
  try {
    const r = await api.get<{ valid: boolean; name: string | null }>(`/api/auth/invite?code=${encodeURIComponent(code)}`, { mode: "probe" });
    return inviteLine(r);
  } catch {
    return null;
  }
}

/** The line for the invite answer: "Sam invited you. Take the quiz and you will be friends." */
export function inviteLine(r: { valid: boolean; name: string | null } | null): string | null {
  const name = r?.valid ? r.name?.trim() : "";
  return name ? `${name} invited you. Take the quiz and you will be friends.` : null;
}

export function readLanding(search: string): Landing {
  const p = new URLSearchParams(search);
  return { signedIn: p.get("signed_in") === "1" ? "1" : null, invite: p.get("invite") };
}

/** Hands a note to the next screen (read once by /signin). */
export function passNote(text: string) {
  try {
    sessionStorage.setItem("signin_note", text);
  } catch {
    /* no storage: no note */
  }
}

export function takeNote(): string | null {
  try {
    const t = sessionStorage.getItem("signin_note");
    sessionStorage.removeItem("signin_note");
    return t;
  } catch {
    return null;
  }
}

/**
 * The `?invite=` handler. Keeps the code; when signed in, redeems it and returns
 * the note to show (or null). Errors from the redeem come back as their note.
 */
export async function onInvite(l: Landing): Promise<string | null> {
  if (l.invite && l.invite.trim()) writeInvite(l.invite);
  const code = readInvite();
  if (!code) return null;
  if (isMock()) return inviteLine({ valid: true, name: "Sam" });
  // R1-14: a browser that was never signed in goes straight to the inviter's name (no
  // GET /api/auth/me, whose 401 Chromium logs as a console error).
  if (!sessionHint()) return inviterNote(code);
  const me = await probeMe().catch(() => null);
  if (!me) return inviterNote(code);
  try {
    const r = await api.post<{ friend: { username: string | null } | null }>("/api/invite/redeem", { code }, { mode: "action" });
    writeInvite(null);
    return r.friend ? `You and ${r.friend.username ?? "—"} are friends.` : null;
  } catch (e) {
    writeInvite(null);
    const ui = (e as { ui?: { kind: string; text?: string } }).ui;
    return ui && ui.kind === "note" && ui.text ? ui.text : null;
  }
}
