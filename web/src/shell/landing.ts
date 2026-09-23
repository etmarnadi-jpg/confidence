// What `/` does with its query string (FULL-BUILD-SPEC §1.5). Phase B leaves
// these as stubs that call nothing, so the marketing page never breaks; Phase C
// fills them in:
// - `/?signed_in=1`: GET /api/auth/me (probe) and "save the plan", then /app.
// - `/?signed_in=0&error=<code>`: /signin with the note for that code.
// - `/?invite=<CODE>`: keep it as localStorage.pending_invite; redeem it when
//   the visitor is signed in and show "You and <username> are friends."
export type Landing = { signedIn: "1" | "0" | null; error: string | null; invite: string | null };

export function readLanding(search: string): Landing {
  const p = new URLSearchParams(search);
  const s = p.get("signed_in");
  return { signedIn: s === "1" || s === "0" ? s : null, error: p.get("error"), invite: p.get("invite") };
}

/** Phase C: the `?signed_in=` handler. Does nothing yet. */
export async function onSignedIn(_l: Landing): Promise<void> {
  return;
}

/** Phase C: the `?invite=` handler. Does nothing yet. */
export async function onInvite(_l: Landing): Promise<void> {
  return;
}
