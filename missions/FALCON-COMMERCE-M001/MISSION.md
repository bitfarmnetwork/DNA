---
id: FALCON-COMMERCE-M001
title: "FalconX Commerce — All-Cloudflare Educational Children's PDF Book Platform (Malaysia)"
status: READY_FOR_REVIEW
assigned_role: fullstack-builder
supervisor: architect
approver: L4-Human-Principal
governance_tier: T3
domains:
  - architecture
  - ui
  - security
  - testing
  - tooling
skills:
  - frontend-design
  - impeccable
  - ui-ux-pro-max
  - mobile-native
  - break-ui
  - animate
allowed_paths:
  - projects/falcon-ecommerce/
  - design-system/falcon-ecommerce/
  - missions/FALCON-COMMERCE-M001/
  - missions/REGISTRY.json
  - memory/inbox/
  - memory/approved/
  - memory/INDEX.md
deliverables:
  - design-system/falcon-ecommerce/MASTER.md
  - projects/falcon-ecommerce/README.md
  - projects/falcon-ecommerce/package.json
  - projects/falcon-ecommerce/wrangler.toml
  - projects/falcon-ecommerce/.env.example
  - projects/falcon-ecommerce/migrations/0001_init.sql
  - projects/falcon-ecommerce/seeds/demo-seed.sql
  - projects/falcon-ecommerce/worker/index.ts
  - projects/falcon-ecommerce/src/App.tsx
  - projects/falcon-ecommerce/tests/acceptance.test.ts
  - projects/falcon-ecommerce/docs/DECISIONS.md
  - projects/falcon-ecommerce/docs/SECURITY.md
  - projects/falcon-ecommerce/docs/SETUP.md
  - projects/falcon-ecommerce/docs/MERCHANT-GUIDE-BM.md
  - projects/falcon-ecommerce/docs/TEST-RESULTS.md
  - projects/falcon-ecommerce/docs/BACKUP-RESTORE.md
  - projects/falcon-ecommerce/docs/COSTS-AND-LIMITS.md
  - projects/falcon-ecommerce/docs/DEPLOYMENT.md
validation_commands:
  - npm --prefix projects/falcon-ecommerce run build
  - npm --prefix projects/falcon-ecommerce test
  - npx --yes impeccable detect projects/falcon-ecommerce/index.html projects/falcon-ecommerce/src/styles/falconx-commerce.css
  - node scripts/verify-dna.mjs
---

# Mission `FALCON-COMMERCE-M001`: FalconX Commerce (Master Build Directive v4.0)

## 1. Objective

Build, verify, and deliver **FalconX Commerce** (`projects/falcon-ecommerce/`), a secure, premium, mobile-first all-Cloudflare e-commerce platform selling Malaysian children's educational PDF activity books (each purchase delivers both **Full Color** and **Low Ink** home-printing editions), operating at an **RM0** free-tier target with manual TNG Merchant verification, WhatsApp proof & customer support (`60174846608`), private Cloudflare R2 fulfilment, D1-only business analytics, and mobile-first merchant administration — plus complete package delivery to Google Drive (`DNA Output/falcon-ecommerce/`).

## 2. Resource & Operational Constraints

- **All-Cloudflare Stack**: Cloudflare Workers + Workers Static Assets (Vite + React + TypeScript), Cloudflare D1 (SQLite, integer `sen`, UTC storage, `Asia/Kuala_Lumpur` reporting), Cloudflare R2 (private bucket, zero public paid PDF exposure), Cloudflare Cron Triggers, Cloudflare Turnstile, Cloudflare Access JWT + signed owner passkey/session fallback, Telegram Bot API notifications.
- **Zero Forbidden Dependencies**: No paid SaaS, no custom domain required during pilot, no payment gateway/webhooks, no email service during pilot, no Google Sheets, no Apps Script, no Supabase, no external reporting DB.
- **Protected Paths**: `DNA.md`, `protocol/GOVERNANCE.md`, `protocol/ORG.md`, `protocol/VALIDATION.md` remain untouched. Unrelated projects (`falcon-console`, `skill-eval-harness`) remain intact.
- **Experimental Independence**: Pure `MUSK VISION-FALCON01` lineage; zero imports from unrelated protocols.

## 3. Acceptance Criteria

- [x] Phase 0 infrastructure & quota verification documented with official Cloudflare links (`docs/COSTS-AND-LIMITS.md`).
- [x] Versioned D1 SQL migration (`migrations/0001_init.sql`) implementing `settings`, `products`, `product_assets`, `orders`, `order_items`, `downloads`, `download_sessions`, `audit_log`, `refunds`, `rate_limits`, `admin_sessions`, `backups_manifest`, and Phase-2-ready `bundles` / `bundle_items`, with partial unique index on verified non-null `orders.payment_reference`.
- [x] Bilingual (`BM` default + `EN` toggle) mobile-first storefront with distinct children's activity-book visual system (`design-system/falcon-ecommerce/MASTER.md`), age/theme filters, Full Color vs Low Ink preview switcher, cart, Turnstile-verified idempotent checkout, TNG QR/link payment page, WhatsApp click-to-chat proof (`https://wa.me/60174846608`), and `Cache-Control: no-store` / `Referrer-Policy: no-referrer` protected order status & download page (`/order/<order_id>?t=<status_token>` with HttpOnly session cookie token-stripping).
- [x] Mobile-first Merchant Admin Dashboard (`/admin`) with Cloudflare Access JWT verification + owner credential/passkey HMAC session auth, CSRF protection, Overview, Orders (state machine, duplicate-reference rejection, link regeneration, access extension, allowance reset, refund recording), Products (add/edit/publish/reorder + multipart/chunked R2 mobile uploads without redeployment), Customers, D1 Reports & CSV exports (formula-injection safe, `Asia/Kuala_Lumpur` boundaries), Settings, Audit History, and D1/R2 Integrity Reconciliation.
- [x] Cron Trigger scheduled jobs (expire unpaid orders without discarding proof, flag stale proof submissions, pending-order Telegram digest, clean expired sessions/multipart uploads, weekly private R2 JSON backup + R2 asset checksum inventory).
- [x] Automated test suite (`tests/acceptance.test.ts`) executing tests #1–#39 against real SQLite/D1 + Worker fetch/scheduled handlers, parsed-DOM `impeccable detect` inspection, and `node scripts/falcon.mjs validate --mission FALCON-COMMERCE-M001` passing all 5 FALCON gates (Test #40 clearly recorded as `NOT TESTED` pending live owner RM1 TNG transaction).
- [ ] Official file uploads inside Google Drive `DNA Output/falcon-ecommerce/` (`1FlmbW8-c9jJs6dZXXJ9IZ_sjx88ftmxK`): 7 structured subfolders (`01-Final-Product` .. `07-Handover`) created; file upload calls hit Merge's temporary file-transfer rate limit and are staged in `projects/falcon-ecommerce/.local-deliverables/` (`MANIFEST.json` + 19 SHA-256 verified files) ready to retry after >=15 seconds.
