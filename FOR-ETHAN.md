# For Ethan: let Confidence send sign-in codes to everyone

**Done (27 September 2026): your sender is up and switched on for the live site.** Codes now go
out from your Gmail to any address, up to 80 a day (Google allows 100; the app stops at 80 to keep 20 spare). Nothing below needs doing again unless you
change or remove the script. (Before this, only your own inbox got sign-in codes.)

*The rest of this page is the record of how it was set up (history). The next paragraph
described the site before the switch, not now.*

~~Anyone else who types their email on Confidence gets no code.~~ These steps put up a small
sender inside your own Gmail (free, no web address to buy). After it, codes come from your
Gmail address and reach anybody, up to 80 people a day. About five minutes, on your Mac.

## Before you start

- [ ] Be signed in to the Gmail account the codes should come from, in your browser.
- [ ] Have Terminal open on the Mac.

## The steps

1. **Copy the sender to your clipboard.** In Terminal, paste this line and press Return:

   ```
   ssh dgx_spark cat ~/ethan/critique-clone/app/tools/gmail-sender.gs | pbcopy
   ```

2. **Make the project.** Open https://script.google.com and press **New project**.
   Click the title "Untitled project" at the top and call it `Confidence sign-in codes`.

3. **Paste it in.** Click inside the code box, press Cmd+A, then Cmd+V (this replaces what
   was there). Press Cmd+S to save.

4. **Copy the password to your clipboard** (it is never shown on screen). In Terminal:

   ```
   ssh dgx_spark cat ~/ethan/secrets/confidence-gmail-script-secret | pbcopy
   ```

5. **Put the password in.** In the script page, press the gear on the left (**Project
   Settings**). Scroll to the bottom, **Script Properties**, press **Add script property**.
   - Property: `CONFIDENCE_SECRET`
   - Value: click the box and press Cmd+V

   Press **Save script properties**. Then clear the clipboard in Terminal:

   ```
   pbcopy < /dev/null
   ```

6. **Switch it on.** Press the blue **Deploy** button (top right), then **New deployment**.
   Press the gear next to "Select type" and pick **Web app**. Set:
   - Description: `Confidence`
   - Execute as: **Me**
   - Who has access: **Anyone**

   Press **Deploy**.

7. **Allow it.** Google asks for permission: press **Authorize access**, pick your Gmail.
   It warns "Google hasn't verified this app" (it is yours, nobody has reviewed it):
   press **Advanced**, then **Go to Confidence sign-in codes (unsafe)**, then **Allow**.

8. **Copy the web app address.** Google shows a **Web app** address ending in `/exec`.
   Press **Copy** under it. Then in Terminal (this saves it on the Spark, it prints nothing):

   ```
   pbpaste | tr -d ' \r\n' | ssh dgx_spark 'umask 077; cat > ~/ethan/secrets/confidence-gmail-script-url'
   ```

9. **Tell the manager:** "The Confidence Gmail script is up." That is all. The manager
   checks it sends to you, then puts it on the live site.

## If something goes wrong

- Step 7 shows no warning and no Allow button: press Deploy, **Manage deployments**, and
  check the web app is there. If not, do step 6 again.
- You ever change the script: press Deploy, **Manage deployments**, the pencil, set
  Version to **New version**, Deploy. Editing alone does not change what is live.

## For the manager (not Ethan): after he says it is up

On the Spark, in `~/ethan/critique-clone/app`:

1. `node ops/gmail-script-check.mjs <Ethan's own address>`: sends one check email through
   the script and prints `works (N emails left today)` or `does not work: <reason>`.
2. Only with a live deploy that Ethan has approved (never on the TEST Worker):
   `node ops/wrangler.mjs secret put GMAIL_SCRIPT_URL < ~/ethan/secrets/confidence-gmail-script-url`
   and `node ops/wrangler.mjs secret put GMAIL_SCRIPT_SECRET < ~/ethan/secrets/confidence-gmail-script-secret`.
   A `secret put` changes the running live Worker at once. README "Sign-in mail (Part C)".
