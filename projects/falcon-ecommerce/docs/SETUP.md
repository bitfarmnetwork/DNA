# Setup & Configuration Guide — FalconX Commerce

## 1. Prerequisites

- **Node.js**: `>= 22.18.0` (uses built-in `node:sqlite` for zero-dependency local D1 emulation).
- **Cloudflare Account**: Free plan with Workers, D1, R2, Turnstile, and Zero Trust Access enabled.
  - *Note*: Cloudflare R2 Free Tier includes 10 GB-month storage and zero egress fees, but Cloudflare requires a payment method on file to activate the R2 service.

## 2. Local Development & Full-Stack Verification

```bash
cd projects/falcon-ecommerce
npm install

# Run TypeScript check + production Vite client build
npm run build

# Run Mandatory Acceptance Test Suite (#1–#39)
npm test

# Start local full-stack Worker + SQLite D1 + R2 preview server on http://0.0.0.0:4174
npm run dev
```

Default local credentials (for local dev only — never used in production):
- Storefront: `http://localhost:4174`
- Merchant Admin: `http://localhost:4174/admin` (`ADMIN_PASSPHRASE`: `falconx-local-dev-passphrase`)

## 3. Cloudflare Resource Provisioning (Pilot Setup — No Custom Domain Required)

```bash
cd projects/falcon-ecommerce
npx wrangler login

# 1. Create D1 Database
npx wrangler d1 create falcon-ecommerce-db
# Copy the returned `database_id` into `wrangler.toml` under `[[d1_databases]]`

# 2. Create Private R2 Bucket (DO NOT enable public bucket access / r2.dev!)
npx wrangler r2 bucket create falcon-ecommerce-assets

# 3. Apply D1 Schema Migration
npm run db:migrate:remote

# 4. (Optional for Pilot Testing Only) Seed demo & draft catalog rows
npx wrangler d1 execute falcon-ecommerce-db --remote --file=./seeds/demo-seed.sql
```

## 4. Configuring Secrets & Cloudflare Turnstile

1. In Cloudflare Dashboard -> **Turnstile** -> **Add Widget**:
   - Hostname: `<your-worker-name>.<your-subdomain>.workers.dev`
   - Mode: **Managed**
   - Copy **Site Key** into `wrangler.toml` (`[vars] TURNSTILE_SITE_KEY = "..."`).
2. Set encrypted Worker secrets:
   ```bash
   # Store only the SHA-256 hex digest of your strong owner passphrase:
   npx wrangler secret put ADMIN_PASSPHRASE_SHA256
   npx wrangler secret put ORDER_TOKEN_PEPPER
   npx wrangler secret put TURNSTILE_SECRET_KEY
   # Optional Telegram alerts:
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   ```

## 5. Configuring Cloudflare Zero Trust Access for `/admin`

1. Open **Cloudflare Zero Trust** -> **Access** -> **Applications** -> **Add an application** -> **Self-hosted**.
2. Application domain: `<your-worker-name>.<your-subdomain>.workers.dev`, Path: `admin` (and add a second path `api/admin` or protect both under `/admin*` and `/api/admin*`).
3. Create an **Allow** policy restricted to the owner's email address (One-Time PIN or Google Workspace).
4. Copy your Zero Trust **Team Domain** (`<team>.cloudflareaccess.com`) and the Application **Audience (AUD) Tag**, then set them:
   ```bash
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
   npx wrangler secret put CF_ACCESS_AUD
   ```
5. Our Worker (`worker/admin.ts`) verifies `Cf-Access-Jwt-Assertion` directly against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` using WebCrypto RS256, ensuring `/api/admin/*` cannot be bypassed even on `*.workers.dev`.

## 6. Telegram Bot Notifications (Optional)

1. Message `@BotFather` on Telegram -> `/newbot` -> copy the HTTP API token into `npx wrangler secret put TELEGRAM_BOT_TOKEN`.
2. Send a message to your bot, retrieve your numeric `chat_id`, and paste it into `/admin` -> **Tetapan** -> **ID Sembang Telegram**.
