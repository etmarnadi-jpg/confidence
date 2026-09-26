# The invite-only gate (removed 26 September 2026, Part B)

What it was: a switch that made sign-up need an invite code. On by default
(`admin.json` `"invite_only": true`), overridden by the D1 `settings` row `invite_only`
("1"/"0"), turned on and off from `/admin` (`PATCH /api/admin/settings`). With it on, a new
email got 403 `invite_required` from `POST /api/auth/magic-link`, and `/start` showed an
invite-code step (`/start/invite`, `InviteStep`) before question 1. `/api/health` and
`/api/admin/overview` reported it as `invite_only`.

Why it went: Ethan, 25 September 2026: "it genuinely needs an invite code ... we should
remove that". Spec: `../../../SIGNIN-CLEANUP-MARK-SPEC-2026-09-25.md`, section B. Anyone with
an email can join now.

What stayed: friend invites. `/?invite=<CODE>` keeps the code in the browser; it rides on the
sign-in link and a new account made with it is friends with the code's owner at once;
a signed-in person can redeem a code (`POST /api/invite/redeem`). The admin codes
(`POST/GET /api/admin/invites`) stayed too: a code on a link still counts who came through
it (`users.invite_code_used`, the Uses column on `/admin`); it no longer lets anyone in or
keeps anyone out.

The files here are copies of the removed code, taken from commit 97c2c08 (the last commit
with the gate). They are history, not code: nothing imports them.

| File | Was in |
|---|---|
| `settings.inviteOnly.ts.txt` | `src/lib/settings.ts` |
| `auth.magic-link-gate.ts.txt` | `src/routes/auth.ts` (magic-link and verify) |
| `admin.patch-settings-route.ts.txt` | `src/routes/admin.ts` |
| `admin.json.before.txt` | `admin.json` |
| `Quiz.InviteStep-and-StartGate.tsx.txt` | `web/src/screens/Quiz.tsx` |
| `front-end-bits.ts.txt` | `web/src/data/onboarding.ts`, `web/src/data/admin.ts`, `web/src/api.ts`, `web/src/shell/landing.ts` |
| `Admin.toggle.tsx.txt` | `web/src/screens/Admin.tsx` |
| `api.test.invite-switch-section.ts.txt` | `test/api.test.ts` |

The D1 row `settings.invite_only` may still exist in each database; nothing reads it.
