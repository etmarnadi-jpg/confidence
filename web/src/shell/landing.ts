// What `/` does with its query string (FULL-BUILD-SPEC §1.5):
// - `/?signed_in=1`: the Landing screen (screens/Landing.tsx) runs "save the plan".
// - `/?signed_in=0&error=<code>`: /signin with the note for that code.
// - `/?invite=<CODE>`: kept as localStorage.pending_invite while the marketing page
//   stays; when the visitor is signed in, POST /api/invite/redeem and the note
//   "You and <username> are friends.", then pending_invite is cleared.
import { api } from "../api.ts";
import { probeMe } from "../data/onboarding.ts";
import { isMock } from "../data/mode.ts";
import { readInvite, writeInvite } from "../quiz.ts";

export type Landing = { signedIn: "1" | "0" | null; error: string | null; invite: string | null };

export function readLanding(search: string): Landing {
  const p = new URLSearchParams(search);
  const s = p.get("signed_in");
  return { signedIn: s === "1" || s === "0" ? s : null, error: p.get("error"), invite: p.get("invite") };
}

/** The note /signin shows after a failed link (`/?signed_in=0&error=<code>`). */
export function linkErrorNote(code: string | null): string {
  if (code === "invite_required") return "That invite code is no longer valid. Ask for a new one.";
  return "That link has expired. Send a new one.";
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
  if (!code || isMock()) return null;
  const me = await probeMe().catch(() => null);
  if (!me) return null;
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
