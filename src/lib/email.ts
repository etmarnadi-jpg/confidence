import type { Env } from "../env";

export type EmailResult = { ok: true; id?: string } | { ok: false; skipped: boolean; error: string; detail?: string };

/**
 * Send one email through Resend. On a Worker without RESEND_API_KEY (the test
 * Worker) nothing is sent and the call reports `skipped`.
 * Logs never contain the address or the body.
 */
export async function sendEmail(env: Env, to: string, subject: string, text: string): Promise<EmailResult> {
  if (!env.RESEND_API_KEY) {
    console.log(JSON.stringify({ email: "skipped", reason: "no_resend_key", subject }));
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
      console.log(JSON.stringify({ email: "failed", status: res.status, subject }));
      return { ok: false, skipped: false, error: `resend_${res.status}`, detail };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    console.log(JSON.stringify({ email: "sent", subject }));
    return { ok: true, id: data.id };
  } catch (err) {
    console.log(JSON.stringify({ email: "failed", error: String(err instanceof Error ? err.message : err), subject }));
    return { ok: false, skipped: false, error: "network" };
  }
}
