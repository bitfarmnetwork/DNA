# Security Architecture & Threat Model — FalconX Commerce

## 1. Threat Model Summary

| Asset | Threat | Control Implemented |
|---|---|---|
| Paid PDF Editions (`full_color`, `low_ink`, `bonus`) | Direct bucket enumeration, URL guessing, unpaid download, link sharing | Private R2 bucket (zero public bucket domain); `/r2-public/*` strictly restricted to `public-previews/*` and `public-qr/*` plus D1 `product_assets` denylist check; paid PDFs require `orders.status = 'paid'`, valid `access_expires_at`, and remaining `download_sessions`. |
| Customer Order Page (`/order/<order_id>`) | Token leakage via `Referer`, browser history, search indexing, or brute force | 256-bit high-entropy `status_token`; only `SHA-256` hash stored in D1; `?t=` exchanged into `HttpOnly; SameSite=Lax` cookie (`fx_ord_<id>`) and stripped via `history.replaceState`; `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`. |
| Manual TNG Payment Verification | Fake WhatsApp screenshots, customer-supplied reference spoofing, duplicate receipt reuse | Customer proof (`proof_submitted`) NEVER unlocks downloads; `customer_submitted_reference` is stored separately from merchant-verified `payment_reference`; unique SQLite partial index `idx_orders_unique_verified_payment_ref` blocks duplicate verified TNG references across orders. |
| Checkout Endpoint (`POST /api/checkout`) | Bot order flooding, Turnstile bypass, double-tap duplicate orders | Server-side Cloudflare Turnstile verification (`siteverify`), D1 sliding-window IP rate limit (`10 / 10 min`), strict server-side D1 price calculation (`price_sen`), idempotent `request_key` + `checkout_payload_hash`. |
| Merchant Admin (`/admin`, `/api/admin/*`) | Unauthorized access, CSRF, session forgery, brute force | Optional/recommended Cloudflare Zero Trust Access JWT (`Cf-Access-Jwt-Assertion` RS256 JWKS check) + `ADMIN_PASSPHRASE` constant-time login (`5 / 15 min` IP rate limit) + HMAC-SHA256 `HttpOnly` cookie + `X-CSRF-Token` & `Origin` validation on all `POST`/`PUT`/`DELETE` routes. |
| CSV Financial Exports | Spreadsheet formula execution in Excel / LibreOffice / Numbers | `sanitizeCsvCell()` prefixes any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (including after leading whitespace) with `'` and RFC-4180 quotes fields. |
| Secrets & PII | Bundle exposure, repository leaks, verbose error dumps | All secrets injected via Cloudflare Worker Secrets (`wrangler secret put`); neutral `403` recovery responses omit customer name, phone, and email when token is missing/invalid. |

## 2. Secret Inventory

Never commit real secrets to Git or `wrangler.toml`. Configure via `wrangler secret put`:

- `ADMIN_PASSPHRASE_SHA256` — Lowercase 64-char SHA-256 hex digest of the owner passphrase (even Worker memory never holds the plaintext passphrase!).
- `ORDER_TOKEN_PEPPER` — 32+ byte random hex/base64 secret used for HMAC signing of customer/admin session cookies and deterministic generation-1 idempotent recovery.
- `TURNSTILE_SECRET_KEY` — Cloudflare Turnstile secret key (only `VITE_TURNSTILE_SITE_KEY` / `TURNSTILE_SITE_KEY` is public).
- `TELEGRAM_BOT_TOKEN` — Optional Telegram Bot API token used exclusively server-side in `worker/telegram.ts`.
- `CF_ACCESS_TEAM_DOMAIN` & `CF_ACCESS_AUD` — Cloudflare Zero Trust team domain and Application Audience (`AUD`) tag for `/admin` & `/api/admin/*`.

## 3. Incident Response Runbook

1. **Suspected Leaked Customer Order Link**:
   - Open `/admin` -> **Pesanan** -> select the order -> tap **Jana Semula Pautan Peribadi**.
   - This atomically rotates `orders.status_token_hash`, increments `token_generation`, invalidates all prior `?t=` URLs and `fx_ord_*` cookies, and clears active `download_sessions`.
2. **Suspected Compromised `ADMIN_PASSPHRASE` or `ORDER_TOKEN_PEPPER`**:
   - Rotate immediately via `npx wrangler secret put ADMIN_PASSPHRASE` and `npx wrangler secret put ORDER_TOKEN_PEPPER`. Rotating `ORDER_TOKEN_PEPPER` invalidates all existing admin and customer cookies immediately.
3. **Abusive Traffic Spike / Storefront Pause**:
   - Open `/admin` -> **Tetapan** -> set **Mod Penyelenggaraan** to **Aktif** (`maintenance_mode = true`) to block new checkouts while keeping existing paid customer downloads operational.
