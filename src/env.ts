export interface Env {
  DB: D1Database;
  // PHOTOS: R2Bucket;   // switched on once R2 is enabled on the account

  // vars
  LLM_BASE_URL: string;
  APP_ORIGIN: string;
  FROM_EMAIL: string;

  // secrets
  LLM_API_KEY: string;
  SESSION_SECRET: string;
  ADMIN_TOKEN: string;
  RESEND_API_KEY: string;
  TEST_MAGIC_BYPASS?: string;
}

export const VERSION = "0.1.0";
