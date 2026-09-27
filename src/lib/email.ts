import type { Env } from "../env";
import { codeSubject, codeText } from "./signin-code";

export type EmailResult = { ok: true; id?: string; /** The Gmail script: emails it may still send today (R1-2). */ left?: number } | { ok: false; skipped: boolean; error: string; detail?: string };

/**
 * Send one email through Resend. On a Worker without RESEND_API_KEY (the test
 * Worker) nothing is sent and the call reports `skipped`.
 * Logs never contain the address or the body; `logAs` stands in for the subject in the
 * log when the subject itself is secret (the sign-in code's subject holds the code).
 */
export async function sendEmail(env: Env, to: string, subject: string, text: string, logAs: string = subject): Promise<EmailResult> {
  if (!env.RESEND_API_KEY) {
    console.log(JSON.stringify({ email: "skipped", reason: "no_resend_key", subject: logAs }));
    return { ok: false, skipped: true, error: "no_resend_key" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.FROM_EMAIL, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Resend's own message goes back to the caller (the admin test route shows
      // it); it is never logged, since it can name an address.
      const detail = await res
        .json()
        .then((j) => String((j as { message?: unknown }).message ?? "").slice(0, 300))
        .catch(() => "");
      console.log(JSON.stringify({ email: "failed", status: res.status, subject: logAs }));
      return { ok: false, skipped: false, error: `resend_${res.status}`, detail };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    console.log(JSON.stringify({ email: "sent", subject: logAs }));
    return { ok: true, id: data.id };
  } catch (err) {
    console.log(JSON.stringify({ email: "failed", error: String(err instanceof Error ? err.message : err), subject: logAs }));
    return { ok: false, skipped: false, error: "network" };
  }
}

/** How long the Worker waits for Ethan's Gmail script. Part C had 8 s; Fix 3 (27 Sep 2026)
 * made it 20 s: Google's reply time was measured from 4.9 s to over 20 s while the script
 * itself runs in under 2 s, so at 8 s a stranger could get the code and still be told
 * "could not send". A time-out now counts as sent (see sendSignInCode). */
export const GMAIL_SCRIPT_TIMEOUT_MS = 20_000;

/** Part C: the Gmail route is used only when both secrets are set (URL and shared secret). */
export function gmailScriptReady(env: Pick<Env, "GMAIL_SCRIPT_URL" | "GMAIL_SCRIPT_SECRET">): boolean {
  return Boolean(env.GMAIL_SCRIPT_URL?.trim() && env.GMAIL_SCRIPT_SECRET?.trim());
}

/**
 * Why the script call did not come back with `ok: true`:
 * - `network`: no answer at all (the request never got through), `http_<status>`: a non-2xx,
 *   `unreadable`: a 200 that is a Google page, not the script's JSON (the script never ran),
 *   `refused`: the script said `ok: false`. Each of these clearly did not send.
 * - `timeout`: no full answer inside the wait; `cut_off`: Google answered 200 and the reply was
 *   then cut off. Google may well have sent (the script runs before Google answers), so these
 *   are counted as sent.
 */
export type ScriptError = "network" | `http_${number}` | "unreadable" | "refused" | "timeout" | "cut_off";
export type ScriptResult = { ok: true; left?: number } | { ok: false; error: ScriptError };

/** Fix 3: only these mean the script clearly did not send, so only these go on to Resend. */
export function scriptClearlyFailed(error: ScriptError): boolean {
  return error !== "timeout" && error !== "cut_off";
}

const isTimeout = (err: unknown) => {
  const name = err instanceof Error || (typeof DOMException !== "undefined" && err instanceof DOMException) ? (err as Error).name : "";
  return name === "TimeoutError" || name === "AbortError";
};

/**
 * Part C (ported from the Bible site's sendViaGmailScript, auth-core.mjs): one email
 * through Ethan's own Google Apps Script (tools/gmail-sender.gs), which sends it from
 * his Gmail: free, no domain, and it reaches anybody (100 recipients a day).
 * The script always answers 200; whether it sent is in its JSON (`ok`). Nothing here
 * logs the secret, the address, the subject or the body: only which way it went and a
 * short reason word (the script's own error text can name an address, so it is never
 * logged or returned).
 */
export async function sendViaGmailScript(
  env: Pick<Env, "GMAIL_SCRIPT_URL" | "GMAIL_SCRIPT_SECRET">,
  to: string,
  subject: string,
  text: string,
  timeoutMs: number = GMAIL_SCRIPT_TIMEOUT_MS,
): Promise<ScriptResult> {
  let res: Response;
  try {
    res = await fetch(String(env.GMAIL_SCRIPT_URL).trim(), {
      method: "POST",
      // text/plain on purpose (as the Bible site): Google's script service answers any
      // other content type with a pre-check that refuses the real request.
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret: String(env.GMAIL_SCRIPT_SECRET).trim(), to, subject, text, name: "Confidence" }),
      // Google answers the POST with a redirect to the script's reply.
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return { ok: false, error: isTimeout(err) ? "timeout" : "network" };
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, error: `http_${res.status}` };
  }
  let raw: string;
  try {
    raw = await res.text();
  } catch (err) {
    // Google answered 200 (the script has run by then), and the reply did not finish.
    return { ok: false, error: isTimeout(err) ? "timeout" : "cut_off" };
  }
  let said: { ok?: unknown; left?: unknown };
  try {
    said = JSON.parse(raw.slice(0, 2000));
  } catch {
    // A Google sign-in page or an error page, not the script's JSON.
    return { ok: false, error: "unreadable" };
  }
  if (said?.ok !== true) return { ok: false, error: "refused" };
  return { ok: true, left: typeof said.left === "number" ? said.left : undefined };
}

/**
 * Part A: the sign-in code email (subject "123456 is your Confidence code", the code
 * first). The one function every sign-in code goes through.
 *
 * Part C: when GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET are both set, the code goes out
 * through Ethan's Gmail script first. Without the two secrets: Resend only, as before.
 * On the test Worker none of these secrets exist, so nothing is sent (skipped).
 * Only sign-in codes use the script: its 100-a-day allowance is kept for them.
 *
 * Fix 3 (27 Sep 2026): the Worker waits up to 20 s for the script. When the answer does
 * not come in time (or is cut off after Google's 200), the code is counted as SENT and
 * the log says `gmail_timeout` (or `gmail_cut_off`); Resend is not tried, because the script
 * has most likely sent it already, and Resend on onboarding@resend.dev reaches only Ethan,
 * so a stranger would get the code and still read "could not send". Resend is tried once
 * only when the script clearly did not send: no answer at all (network), a non-2xx, a
 * Google page instead of the script's JSON, or the script saying `ok: false`.
 */
export async function sendSignInCode(env: Env, to: string, code: string, scriptTimeoutMs: number = GMAIL_SCRIPT_TIMEOUT_MS): Promise<EmailResult> {
  const subject = codeSubject(code);
  const text = codeText(code);
  if (gmailScriptReady(env)) {
    const viaScript = await sendViaGmailScript(env, to, subject, text, scriptTimeoutMs);
    if (viaScript.ok) {
      console.log(JSON.stringify({ email: "sent", via: "gmail_script", subject: "sign-in code", left: viaScript.left ?? null }));
      return viaScript.left !== undefined ? { ok: true, left: viaScript.left } : { ok: true };
    }
    if (!scriptClearlyFailed(viaScript.error)) {
      console.log(JSON.stringify({ email: `gmail_${viaScript.error}`, via: "gmail_script", counted_as: "sent", subject: "sign-in code", fallback: "none" }));
      return { ok: true };
    }
    console.log(JSON.stringify({ email: "failed", via: "gmail_script", reason: viaScript.error, subject: "sign-in code", fallback: env.RESEND_API_KEY ? "resend" : "none" }));
    if (!env.RESEND_API_KEY) return { ok: false, skipped: false, error: `gmail_script_${viaScript.error}` };
  }
  return sendEmail(env, to, subject, text, "sign-in code");
}
