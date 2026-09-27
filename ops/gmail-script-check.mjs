// Part C: prove Ethan's Gmail script works, from the Spark, before its two secrets go on
// the live Worker. Sends ONE email through the script to the address given (use Ethan's
// own), with the subject "000000 is your Confidence code" and a body that says it is only
// a check. Reads ~/ethan/secrets/confidence-gmail-script-url and
// ~/ethan/secrets/confidence-gmail-script-secret; prints neither, nor the address.
//
//   node ops/gmail-script-check.mjs <address>
//
// Prints one line: "works in N.N s (N emails left today)" or "does not work: <reason>".
// Fix 3 (27 Sep 2026): it waits 20 s, as the Worker does; a time-out there counts as sent,
// so here it says "no answer in 20 s" and asks to look in the inbox.
// Free (Ethan's own Gmail allowance: 1 of 100 a day). Never run it in a loop.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("usage: node ops/gmail-script-check.mjs <address>");
  process.exit(2);
}
const read = (name) => {
  try {
    return readFileSync(join(homedir(), "ethan", "secrets", name), "utf8").trim();
  } catch {
    console.log(`does not work: secrets/${name} is missing`);
    process.exit(1);
  }
};
const url = read("confidence-gmail-script-url");
const secret = read("confidence-gmail-script-secret");
if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url)) {
  console.log("does not work: the saved address is not a script web app address ending in /exec");
  process.exit(1);
}

const began = Date.now();
const took = () => `${((Date.now() - began) / 1000).toFixed(1)} s`;
let res;
try {
  res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      secret,
      to,
      subject: "000000 is your Confidence code",
      text: "This is only a check from the Spark: Confidence's Gmail sender works. There is nothing to type.",
      name: "Confidence",
    }),
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
} catch (err) {
  if (err?.name === "TimeoutError" || err?.name === "AbortError") {
    console.log("not proven: no answer from Google in 20 s (it may still have sent; the Worker counts this as sent). Look in the inbox.");
  } else {
    console.log(`does not work: no answer from Google (${err?.name ?? "error"})`);
  }
  process.exit(1);
}
let text;
try {
  text = await res.text();
} catch (err) {
  console.log(`not proven: Google answered ${res.status} and the reply was cut off after ${took()} (${err?.name ?? "error"}). Look in the inbox.`);
  process.exit(1);
}
let said = null;
try {
  said = JSON.parse(text);
} catch {
  said = null;
}
if (!res.ok || !said) {
  console.log(`does not work: Google answered ${res.status} with a page, not the script's reply (was it deployed with "Who has access: Anyone"?)`);
  process.exit(1);
}
if (said.ok !== true) {
  // The script's own words, with the address taken out in case Google's error names it.
  console.log(`does not work: the script said "${String(said.error ?? "").split(to).join("<address>").slice(0, 200)}"`);
  process.exit(1);
}
console.log(`works in ${took()} (${said.left ?? "?"} emails left today)`);
