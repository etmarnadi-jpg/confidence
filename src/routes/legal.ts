// §4.1 GET /api/legal/terms and /api/legal/privacy (no auth) → { title, updated, markdown }.
// Added in Phase 6: the hardening pass found §4.1's two legal routes missing.
// Plain facts about how this backend actually behaves; no prices (the app is free).
import { Hono } from "hono";
import type { AppEnv } from "../env";

export const legal = new Hono<AppEnv>();

// BH-20: the date the text below last changed (fix round 1, 27 Sep 2026: friend invites
// instead of "invite only"; sign-in codes through the owner's Gmail by Google Apps Script).
export const UPDATED = "2026-09-27";

export const TERMS = `# Terms of use

**Updated ${UPDATED}.**

1. **You must be 13 or older. If you are under 18, a parent or guardian must agree to these
   terms.** You tell us your age in the first question of the quiz, before you sign up. The app
   is closed until you do.
2. **It is free.** There are no payments, subscriptions or ads.
3. **The coach is an AI guess.** Scan scores, body-fat ranges, calories, posture notes, outfit
   scores, speaking feedback, recipes and chat answers come from small AI models. They can be
   wrong. They are not medical, nutritional or psychological advice. Talk to a doctor before
   changing your diet or training if you have any health condition.
4. **Photos.** Only send photos of yourself, your food, your clothes or your ingredients. Photos
   of other people, of anyone under 18, or of nudity, violence, weapons or drugs are refused.
   If you are 13 to 17, photo scans of you (physique, posture, outfit) and progress photos are
   off until you are 18. Food and ingredient photos stay on.
5. **Be kind.** Friend requests, challenges and usernames must not be used to harass anyone.
   Blocked users cannot contact you again.
6. **Daily limits.** Scans, chat messages, voice sessions, plan changes, recipes and sign-in
   emails have daily limits so the free service stays up for everyone.
7. **Friend invites.** Anyone with an email address can join. A friend can send you their invite
   link; if you sign up through it, the two of you become friends. You never need one to join.
8. **Your account.** You can export everything or delete your account at any time, in
   Settings, Export my data and Settings, Delete my account.
9. **No guarantee.** The service may be offline (for example when the coach models are down)
   and may change or stop.
`;

export const PRIVACY = `# Privacy

**Updated ${UPDATED}.**

## What is stored
- Your email, username, your age band (13 to 17, or 18 or older) and when you gave it, your
  time zone and your profile
  (name, goals, units, height, weight, reminder times).
- Your quiz answers, plans, tasks, journal entries, XP, streaks, badges and quests.
- Workouts, sets, body weight, focus and breathing sessions, meals.
- Scan results (the text answer, not the photo), speaking feedback (the transcript you sent),
  recipes and coach chat messages.
- Friends, challenges, invite codes, push subscriptions and the notifications sent to you.
- A hashed session token for each device you sign in on. Passwords, if you set one, are
  stored only as a one-way hash.
- Sign-in codes are stored only as a one-way hash, for 15 minutes, and deleted when used.
- To stop abuse, the sign-in limits keep your connection's address (IP address) for at most
  2 days, to count sign-in emails and tries.

## Photos
- **If you are 13 to 17, no photos of you are taken or kept.** Physique, posture and outfit
  scans and progress photos are off until you are 18. Food and ingredient photos stay on.
- Nobody under 13 can make an account, and nothing they type is kept.
- A scan photo is stored **only if you turn on Save to my progress**.
- Progress photos and your avatar are stored because saving them is the point of those actions.
- Stored photos live in the app's database, readable only by you (or by a signed link you
  open, valid for 1 hour).

## Audio
- No audio is ever sent to or stored by the server. Speech is turned into text on your device.

## Who processes your data
- The app runs on Cloudflare Workers and Cloudflare D1 (database).
- The AI models run on the app owner's own computer, reached through a Cloudflare tunnel.
  Your photos and messages are sent there to be answered and are not kept there.
- Sign-in codes are sent from the app owner's Gmail through Google Apps Script (Google), so
  Google receives your email address and the code to deliver them. Only if that fails is the
  code sent through Resend instead.
- Some reminders and the email that confirms a deleted account are sent through Resend.
- There are no ads, no trackers and no selling of data.

## Logs
- Each request logs its route, status, time taken and your user id. No bodies, photos,
  passwords or keys are logged. Each AI call logs its kind, time and token counts, not the text.

## Your rights
- Settings, Export my data gives you everything the app holds about you, as one file.
- Settings, Delete my account deletes everything and every photo at once. Only a one-way
  hash of your id and email is kept, as proof the deletion happened.
`;

legal.get("/api/legal/terms", (c) => c.json({ title: "Terms of use", updated: UPDATED, markdown: TERMS }));
legal.get("/api/legal/privacy", (c) => c.json({ title: "Privacy", updated: UPDATED, markdown: PRIVACY }));
