// Fix round 1 (27 Sep 2026, BUGHUNT-2026-09-26-round-1.md), R1-3 and R1-4 (must): the Terms and Privacy words.
// The whole Worker app on an in-memory D1 (fix-round-1-harness.ts); the API suite
// (test/api.test.ts, "fix round 1") checks the same on the test Worker where it can.
import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_DIR, fakeD1, load, req, signUp, testEnv } from "./fix-round-1-harness.ts";

const m = await load("fix-round-1-legal");

test("R1-3 / R1-4: Terms describe friend invites (no invite only); Privacy names the owner's Gmail through Google Apps Script, Resend as the fallback", async () => {
  const { d1 } = fakeD1(APP_DIR);
  const env = testEnv(d1);
  const t = await req(m, env, "GET", "/api/legal/terms");
  const p = await req(m, env, "GET", "/api/legal/privacy");
  for (const r of [t, p]) {
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.json.markdown, /invite only|may need an invite|sign-in link/i);
    assert.equal(r.json.updated, "2026-09-27");
  }
  assert.match(t.json.markdown, /\*\*Friend invites\.\*\* Anyone with an email address can join\./);
  assert.match(t.json.markdown, /you become friends\. You never need one to join\./);
  assert.match(p.json.markdown, /Sign-in codes are sent from the app owner's Gmail through Google Apps Script \(Google\)/);
  assert.match(p.json.markdown, /Only if that fails is the\s+code sent through Resend instead\./);
  assert.match(p.json.markdown, /Some reminders and the email that confirms a deleted account are sent through Resend\./);
});
