/**
 * Confidence: the thing that sends the six-digit sign-in codes from Ethan's Gmail.
 * (Part C, 26 September 2026. Copied from the Bible site's tools/gmail-sender.gs and
 * changed for Confidence: the name, the subject it accepts, and the secret, which is
 * read from Script Properties and is never written in this file.)
 *
 * WHAT IT IS. A small program that lives inside Ethan's own Google account and sends
 * one email when the Confidence Worker asks it to. Google runs it for free.
 *
 * WHY IT EXISTS. Resend on onboarding@resend.dev only delivers to the account owner,
 * and sending from any other address needs a web address (a domain) bought and proved.
 * This script IS Gmail: the code goes out from Ethan's real address through Google's
 * own machines, so it lands in anybody's inbox. Free, and no domain.
 *
 * THE LIMIT. 100 recipients a day on an ordinary free Gmail account. The reply says
 * how many are left, and the Worker writes that number in its log.
 *
 * WHAT IT WILL SEND. Only a Confidence sign-in code: one address, a subject of the form
 * "123456 is your Confidence code", a short plain-text body. Anything else is refused,
 * so even somebody who learned the secret could not use it to send other mail as Ethan.
 *
 * HOW TO PUT IT UP: app/FOR-ETHAN.md, step by step (about five minutes, with Ethan's
 * own Google sign-in, which is why it cannot be done for him).
 *
 * If the script is ever changed: Deploy, Manage deployments, the pencil, Version:
 * New version. Editing alone does not change what is live.
 */

// The name of the Script Property that holds the shared secret (Project Settings,
// Script Properties). The same value is the Worker's GMAIL_SCRIPT_SECRET.
var SECRET_PROPERTY = "CONFIDENCE_SECRET";

// The only subject this script sends: the code first, as the Worker writes it.
var SUBJECT_SHAPE = /^\d{6} is your Confidence code$/;

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return reply({ ok: false, error: "Nothing was sent." });

    var secret = String(PropertiesService.getScriptProperties().getProperty(SECRET_PROPERTY) || "").trim();
    // A missing or short secret means the setup was not finished: refuse everything.
    if (secret.length < 32) return reply({ ok: false, error: "The secret is not set in Script Properties." });

    var body = JSON.parse(e.postData.contents);

    // The secret first, before anything is read out or acted on, so a stranger who
    // finds the address learns nothing and sends nothing.
    if (!sameText(String(body.secret || "").trim(), secret)) return reply({ ok: false, error: "Wrong secret." });

    var to = String(body.to || "").trim();
    var subject = String(body.subject || "").trim();
    var text = String(body.text || "");
    if (!to || !subject || !text) return reply({ ok: false, error: "Missing to, subject or text." });

    // One address, and it has to look like one.
    if (!/^[^@\s,;]+@[^@\s,;.]+(\.[^@\s,;.]+)*\.[^@\s,;.]{2,}$/.test(to) || to.length > 254)
      return reply({ ok: false, error: "That is not one email address." });

    // Only a Confidence sign-in code.
    if (!SUBJECT_SHAPE.test(subject)) return reply({ ok: false, error: "Only Confidence sign-in codes are sent." });
    if (text.length > 1000) return reply({ ok: false, error: "The message is too long for a sign-in code." });

    // Refuse before sending rather than letting Google throw, so the Worker gets a
    // plain answer (and then tries Resend).
    if (MailApp.getRemainingDailyQuota() < 1)
      return reply({ ok: false, error: "Today's 100 emails are used up. It resets in under a day." });

    MailApp.sendEmail({ to: to, subject: subject, body: text, name: "Confidence" });

    return reply({ ok: true, left: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply({ ok: false, error: String(err).slice(0, 300) });
  }
}

// Anybody who opens the address in a browser sees this and nothing else.
function doGet() {
  return reply({ ok: false, error: "This address only takes a posted message." });
}

// Compares two strings without stopping at the first different letter.
function sameText(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
