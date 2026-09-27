export interface Env {
  DB: D1Database;
  /** Workers Static Assets (R5): the front-end build. The Worker itself only runs for /api, /api/* and /status. */
  ASSETS?: Fetcher;
  // No R2, ever (Ethan, 22 Sep 2026): photos live in the D1 `photos` table.

  // vars
  LLM_BASE_URL: string;
  APP_ORIGIN: string;
  FROM_EMAIL: string;

  // secrets
  LLM_API_KEY: string;
  SESSION_SECRET: string;
  ADMIN_TOKEN?: string;
  /** 8.37: the owner dashboard password, stored only as a PBKDF2 hash (crypto.ts hashPassword format). */
  ADMIN_DASHBOARD_HASH?: string;
  /** Absent on the test Worker on purpose: it can never send real mail. */
  RESEND_API_KEY?: string;
  /** Part C: Ethan's Google Apps Script (tools/gmail-sender.gs) web app address, ending in /exec.
   * With GMAIL_SCRIPT_SECRET it sends every sign-in code from his Gmail; Resend is the fallback.
   * Never set on the test Worker. */
  GMAIL_SCRIPT_URL?: string;
  /** Part C: the shared secret the script checks (its Script Properties hold the same value). */
  GMAIL_SCRIPT_SECRET?: string;
  /** Test Worker only. Never set on the live Worker. With the matching `x-test-bypass`
   * header the sign-in code comes back in the body (src/lib/signin-code.ts isTestRequest). */
  TEST_MAGIC_BYPASS?: string;
  /** Part A: mixed into every stored sign-in code hash (SHA-256 of code, email, pepper).
   * Without it POST /api/auth/code answers 503 (no code can be made safely). */
  CODE_PEPPER?: string;
  /** Web Push (§4.14), base64url: 65-byte P-256 point / 32-byte private scalar. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  username: string | null;
  age_confirmed_at: string | null;
  /** '13_17' or '18_plus' (final fixes 2/5); NULL with a confirmed age means 18 or older. */
  age_band: string | null;
  is_admin: number;
  timezone: string | null;
  created_at: string;
  last_seen_at: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: SessionUser;
    sessionId: string;
    userId: string;
    /** BH-40: the session the rate limiter already read for this request (null: none), so requireAuth does not read it twice. */
    sessionRead?: { user: SessionUser; sessionId: string } | null;
  };
};

export const VERSION = "0.7.0";
