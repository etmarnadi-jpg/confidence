// Part A (26 Sep 2026): the code screen of `/start/account` and `/signin`. After the email
// step sends POST /api/auth/code, this replaces the form: one input for the 6-digit code
// (inputmode numeric, autocomplete one-time-code, so an iPhone offers the code from Mail),
// the Primary button, "Send a new code" (off for 60 s, with the seconds counting down) and
// "Use a different email". Six digits typed or pasted send POST /api/auth/code/verify at
// once. Plain words for a wrong code (tries left), an expired code and too many wrong tries,
// right under the field (fix round 1, R1-18).
import { useEffect, useState } from "preact/hooks";
import { ApiFailure, failureOf } from "../api";
import { clock, codeDigits, sendOutcome } from "../lib/code";
import { clean } from "../text";
import { Button } from "./Button";
import { Field, Input } from "./Field";
import { Note } from "./Note";
import "./CodeStep.css";

export { sendOutcome };

type Props = {
  /** Prefix for element ids ("si", "acc"). */
  id: string;
  email: string;
  /** Seconds before "Send a new code" turns on. */
  wait: number;
  /** A note to show on arrival (for example after a recent code). */
  intro?: string;
  /** The Primary button's words. */
  submit: string;
  /** Sends a new code; resolves with the seconds until the next one may be sent. */
  resend: () => Promise<number>;
  /** The right code: the Worker has set the session cookie. */
  verify: (code: string) => Promise<void>;
  onDone: () => void;
  onChangeEmail: () => void;
};

export function CodeStep({ id, email, wait, intro, submit, resend, verify, onDone, onChangeEmail }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [dead, setDead] = useState(false);
  const [note, setNote] = useState(intro ?? "");
  // Part D carry-over: failures show in the error style (Note err), never the accent green.
  const [bad, setBad] = useState(false);
  const tell = (t: string) => {
    setNote(t);
    setBad(false);
  };
  const fail = (t: string) => {
    setNote(t);
    setBad(true);
  };
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  const [until, setUntil] = useState(() => Date.now() + wait * 1000);
  const [now, setNow] = useState(() => Date.now());
  const focus = () => (document.getElementById(`${id}-code`) as HTMLInputElement | null)?.focus();
  const left = Math.max(0, Math.ceil((until - now) / 1000));

  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until, left > 0]);

  useEffect(() => {
    focus();
  }, []);

  const again = () => {
    setCode("");
    setTimeout(focus, 0);
  };

  const check = async (value: string) => {
    if (busy || dead || value.length !== 6) return;
    setBusy(true);
    tell("");
    setFieldErr(null);
    try {
      await verify(value);
      onDone();
      return;
    } catch (e) {
      const kind = e instanceof ApiFailure ? e.body?.code : undefined;
      const ui = failureOf(e);
      // R1-18: what is wrong with the code shows right under the field (the error style,
      // read out), not at the bottom of the tile under the two quiet buttons.
      const said = clean(e instanceof ApiFailure ? e.body?.message ?? "" : "");
      if (kind === "code_used_up" || kind === "code_locked") {
        setDead(true);
        setCode("");
        setFieldErr(said || (kind === "code_locked" ? "Too many wrong codes for this address today. Try again tomorrow." : "Too many wrong tries. Send a new code."));
      } else if (kind === "code_expired") {
        setFieldErr(said || "That code has expired. Send a new one.");
        setUntil(Date.now());
        again();
      } else if (kind === "code_wrong") {
        setFieldErr(said || "That code is not right.");
        again();
      } else if (ui.kind === "fields") setFieldErr(ui.fields.code ?? Object.values(ui.fields)[0] ?? "");
      else if (ui.kind === "note") fail(ui.text);
      else if (ui.kind === "offline") fail("Connect to the internet to load this.");
      else fail("That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const onValue = (v: string) => {
    const d = codeDigits(v);
    setCode(d);
    setFieldErr(null);
    if (d.length === 6) void check(d);
  };

  const sendNew = async () => {
    setSending(true);
    tell("");
    setFieldErr(null);
    try {
      const next = await resend();
      setDead(false);
      setUntil(Date.now() + next * 1000);
      setNow(Date.now());
      tell(`New code sent to ${email}.`);
      again();
    } catch (e) {
      const o = sendOutcome(e);
      if (o) {
        setUntil(Date.now() + o.wait * 1000);
        setNow(Date.now());
        tell(o.text);
      } else {
        const ui = failureOf(e);
        if (ui.kind === "note" || ui.kind === "fields") fail(ui.text);
        else if (ui.kind === "offline") fail("Connect to the internet to load this.");
        else fail("Could not send the email. Try again in a minute.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div class="cs">
      <p class="cs-to">
        We sent a 6-digit code to <b>{email}</b>. It works for 15 minutes.
      </p>
      <form
        class="cs-form"
        onSubmit={(e) => {
          e.preventDefault();
          void check(code);
        }}
      >
        <Field label="Code" id={`${id}-code`} error={fieldErr} sentence>
          <Input
            id={`${id}-code`}
            class="cs-in"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={12}
            enterKeyHint="go"
            spellcheck={false}
            value={code}
            onValue={onValue}
            disabled={dead}
            invalid={!!fieldErr}
          />
        </Field>
        <div class="cta">
          <Button kind="p" type="submit" disabled={code.length !== 6 || dead} busy={busy ? "Checking" : null}>
            {submit}
          </Button>
        </div>
        <div class="cs-alt">
          <Button kind="q" class="cs-new" disabled={left > 0 || sending} busy={sending ? "Sending" : null} onClick={sendNew}>
            {left > 0 ? `Send a new code in ${clock(left)}` : "Send a new code"}
          </Button>
          <Button kind="q" onClick={onChangeEmail}>
            Use a different email
          </Button>
        </div>
      </form>
      <Note text={note} err={bad} />
    </div>
  );
}
