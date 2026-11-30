# Architectural Decisions — FalconX Commerce (`FALCON-COMMERCE-M001`)

## ADR-001: Single Cloudflare Worker + Workers Static Assets (Same-Origin) Over Separate Pages + API Worker

- **Decision**: Deploy both the React 19 SPA (`dist/client`) and all API/R2/Cron handlers (`worker/index.ts`) inside a **single Cloudflare Worker** using `[assets]` (`binding = "ASSETS"`, `run_worker_first = true`).
- **Alternatives Considered**:
  1. Cloudflare Pages + Pages Functions (`_Scheduled` cron requires a separate Worker anyway).
  2. Separate Pages frontend + standalone API Worker (introduces cross-origin CORS preflights, `SameSite=None` cookie issues on mobile Safari/iOS WebViews, and two deployments).
- **Rationale**:
  - Eliminates CORS completely: `HttpOnly; SameSite=Lax` customer order cookies and merchant admin cookies work reliably inside WhatsApp in-app browsers, iOS Safari, and Android Chrome.
  - Supports native `[triggers] crons` in the same deployable unit (`wrangler.toml`).
  - Zero custom domain required during pilot (`https://falcon-ecommerce.<subdomain>.workers.dev`).

## ADR-002: All Monetary Arithmetic in Integer `sen` (`MYR`) & UTC Storage with `Asia/Kuala_Lumpur` Reporting

- **Decision**: Every monetary column (`price_sen`, `compare_at_price_sen`, `total_sen`, `payable_sen`, `refunds.amount_sen`) is stored and summed as an integer in Malaysian `sen` (`RM15.00 = 1500`). Timestamps are stored as ISO-8601 UTC strings and converted to `Asia/Kuala_Lumpur` (`UTC+08:00`, no DST) for daily/monthly financial boundaries.
- **Rationale**: Avoids IEEE-754 floating-point drift in multi-book carts, partial refunds, and CSV reconciliations, while ensuring an order paid at `00:30 MYT` (`16:30 UTC` previous day) is attributed to the correct Malaysia business day.

## ADR-003: Cryptographic Checkout Idempotency Without Plaintext Token Storage

- **Decision**:
  - Client generates a persistent UUID `request_key` per checkout attempt (`orders.request_key UNIQUE`) and preserves it across network retries.
  - Initial `status_token` (`token_generation = 1`) is deterministically derived via `HMAC-SHA256(ORDER_TOKEN_PEPPER, "falconx-order-v1:" + orderId + ":" + requestKey)`, while **only** `SHA-256(status_token)` is persisted in `orders.status_token_hash`.
  - If the customer's mobile connection drops mid-response and they tap submit again, the server verifies `checkout_payload_hash`, skips re-consuming the single-use Turnstile token, re-derives the initial `status_token`, and returns the existing order (`replayed_idempotent: true`).
  - When the merchant regenerates a lost link (`token_generation >= 2`), the server generates 256 bits of CSPRNG entropy, overwrites `status_token_hash`, deletes `download_sessions`, and permanently disables deterministic recovery of generation 1.
- **Trade-off**: Requires `ORDER_TOKEN_PEPPER` secret in Worker environment, which is already required to sign session cookies.

## ADR-004: Range-Safe PDF Streaming & 10-Minute Download Session Grouping

- **Decision**: Paid PDFs live exclusively under `products/<slug>/v<version>/*.pdf` in private R2 and stream through `GET /api/orders/:id/download/:assetId`. Download allowances (`max_downloads_per_asset = 10` default) count **download sessions** (`download_sessions` grouped by `(order_id, asset_id, client_hash)` within a 10-minute rolling window), while every individual HTTP request (including `206 Partial Content` `Range: bytes=...` chunks) is logged to `download_events`.
- **Rationale**: Mobile Safari, iOS QuickLook, and Android Chrome PDF viewers routinely issue 4–20 `Range` requests to open a single PDF. Counting raw HTTP requests would falsely lock out paying parents on their very first view.

## ADR-005: Dual-Layer Admin Protection (Cloudflare Access JWT + Signed Owner Session + CSRF)

- **Decision**: `/api/admin/*` verifies Cloudflare Zero Trust Access JWTs (`Cf-Access-Jwt-Assertion` validated via WebCrypto RS256 against Team JWKS when `CF_ACCESS_TEAM_DOMAIN` & `CF_ACCESS_AUD` are set) **plus** an HMAC-signed `HttpOnly` owner session (`ADMIN_PASSPHRASE`) and `X-CSRF-Token` header on all mutating verbs.
- **Rationale**: Cloudflare's Static Assets router does not automatically inject `ctx.access` into Worker handlers on `*.workers.dev`. Verifying the JWKS directly in Worker code guarantees cryptographic Zero Trust enforcement at the API boundary while retaining defense-in-depth passphrase + CSRF protection.

## ADR-006: Mobile-First R2 Uploads (Direct `<20 MiB` + 5 MiB Multipart + Existing R2 Key Registration)

- **Decision**: Merchant Admin supports three complementary PDF ingestion paths without code changes:
  1. Direct `multipart/form-data` upload for PDFs/images up to 20 MiB.
  2. Chunked 5 MiB R2 Multipart Upload (`/api/admin/uploads/multipart/{init,part,complete,abort}`) for larger print-grade PDFs up to 100 MiB within Cloudflare Workers Free 128 MB RAM & request body limits.
  3. Existing R2 object key verification & registration (`/api/admin/assets/register-existing`) if the owner uploads huge files directly in the Cloudflare R2 dashboard.
- **Immutable Versioning**: Uploading a new PDF creates `v(N+1)` and leaves `vN` untouched in R2; existing paid orders keep their `order_item_assets` snapshot pointing to `vN`.
