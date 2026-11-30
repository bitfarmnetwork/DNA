/// <reference types="@cloudflare/workers-types" />

export interface Env {
  DB: D1Database;
  STORAGE: R2Bucket;
  ASSETS: Fetcher;
  // Non-secret vars
  APP_NAME?: string;
  // Secrets (wrangler secret put …)
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD_HASH?: string; // pbkdf2$<iter>$<saltB64url>$<hashB64url> — generate via scripts/hash-password.mjs
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  TURNSTILE_SECRET_KEY?: string;
}
