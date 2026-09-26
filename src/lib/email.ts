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

/**
 * Part A: the sign-in code email (subject "123456 is your Confidence code", the code
 * first). The one function every sign-in code goes through, so the mail route can
 * change in one place (part C adds the Gmail script route here; Resend stays the
 * fallback). Today: Resend only.
 */
export async function sendSignInCode(env: Env, to: string, code: string): Promise<EmailResult> {
  return sendEmail(env, to, codeSubject(code), codeText(code), "sign-in code");
}
