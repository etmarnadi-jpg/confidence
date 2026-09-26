import type { Env } from "../env";
import { codeSubject, codeText } from "./signin-code";

export type EmailResult = { ok: true; id?: string } | { ok: false; skipped: boolean; error: string; detail?: string };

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

/** Part C: how long the Worker waits for Ethan's Gmail script before giving up on it
 * and trying Resend. Google's script service usually answers in 1-3 s (a cold start a
 * few more); 8 s keeps a slow Google from holding the sign-in page. */
export const GMAIL_SCRIPT_TIMEOUT_MS = 8_000;

/** Part C: the Gmail route is used only when both secrets are set (URL and shared secret). */
export function gmailScriptReady(env: Pick<Env, "GMAIL_SCRIPT_URL" | "GMAIL_SCRIPT_SECRET">): boolean {
  return Boolean(env.GMAIL_SCRIPT_URL?.trim() && env.GMAIL_SCRIPT_SECRET?.trim());
}

export type ScriptResult = { ok: true; left?: number } | { ok: false; error: string };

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
    const name = err instanceof Error ? err.name : "";
    return { ok: false, error: name === "TimeoutError" || name === "AbortError" ? "timeout" : "network" };
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined);
    return { ok: false, error: `http_${res.status}` };
  }
  let said: { ok?: unknown; left?: unknown };
  try {
    said = JSON.parse((await res.text()).slice(0, 2000));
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
 * through Ethan's Gmail script first. If that fails for any reason (no answer in 8 s,
 * network, an error page, the script refusing), the same email is tried once through
 * Resend, so nobody is worse off than before part C (Resend on onboarding@resend.dev
 * reaches only Ethan's own inbox). Without the two secrets: Resend only, as before.
 * On the test Worker none of these secrets exist, so nothing is sent (skipped).
 * Only sign-in codes use the script: its 100-a-day allowance is kept for them.
 */
export async function sendSignInCode(env: Env, to: string, code: string): Promise<EmailResult> {
  const subject = codeSubject(code);
  const text = codeText(code);
  if (gmailScriptReady(env)) {
    const viaScript = await sendViaGmailScript(env, to, subject, text);
    if (viaScript.ok) {
      console.log(JSON.stringify({ email: "sent", via: "gmail_script", subject: "sign-in code", left: viaScript.left ?? null }));
      return { ok: true };
    }
    console.log(JSON.stringify({ email: "failed", via: "gmail_script", reason: viaScript.error, subject: "sign-in code", fallback: env.RESEND_API_KEY ? "resend" : "none" }));
    if (!env.RESEND_API_KEY) return { ok: false, skipped: false, error: `gmail_script_${viaScript.error}` };
  }
  return sendEmail(env, to, subject, text, "sign-in code");
}
