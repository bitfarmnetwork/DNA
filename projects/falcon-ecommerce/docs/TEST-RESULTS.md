# Mandatory Acceptance Test Results — FalconX Commerce (`FALCON-COMMERCE-M001`)

- **Execution Environment**: Node.js `v22.22.3` (`node:sqlite` transactional D1 runtime + Range/Multipart R2 runtime + full Cloudflare Worker `fetch` & `scheduled` router), Vite `v6.4.6`, TypeScript `v5.7.3`.
- **Automated Suite Command**: `npm --prefix projects/falcon-ecommerce test` (`projects/falcon-ecommerce/tests/acceptance.test.ts`)
- **Summary**: **39 / 40 `PASS`**, **0 `FAIL`**, **1 `NOT TESTED` (`#40` — requires live merchant Touch 'n Go account & real RM1 transfer by owner)**.
- **Environment Honesty Note**: Automated tests execute against the real Worker request/cron handlers, SQLite D1 schema/indexes, and R2 stream/Range/multipart engine. No headless Chromium binary is installed in this build container, so visual anti-slop DOM inspection was executed via `react-dom/server` parsed-HTML rendering + `npx impeccable detect` (`0` anti-patterns) and interactive live preview server (`0.0.0.0:4174`). Real iOS Safari / Android Chrome physical touch hardware testing and Test #40 live RM1 TNG settlement remain part of the owner go-live checklist (`docs/DEPLOYMENT.md`).

| # | Mandatory Acceptance Test | Status | Verification Evidence |
|---|---|---|---|
| 1 | Browse storefront on mobile and desktop | `PASS` | `GET /` serves responsive SPA (`320px`/`680px`/`920px` breakpoints, `44px+` touch targets) & `GET /api/catalog` returns BM/EN catalog |
| 2 | Filter products by age and theme | `PASS` | Verified multi-age (`5–7`, `7–9`, `9–11`) & theme (`stem`, `school-readiness`, `financial-literacy`) overlap filtering & sort |
| 3 | View product details and both edition sample previews without exposing private PDFs | `PASS` | `/api/catalog` omits all `products/*` R2 keys; public previews load while paid R2 keys remain private |
| 4 | Create single-product and multi-product orders | `PASS` | Verified 1-item (`1500` sen) and 2-item (`3400` sen) integer `sen` totals & `order_items` snapshots |
| 5 | Double-tap / retry checkout with same `request_key` creates only one order | `PASS` | Identical `request_key` returns `replayed_idempotent: true` with same `order_id` & recoverable gen-1 token; mismatched payload returns `409` |
| 6 | Verify Turnstile failure blocks checkout | `PASS` | Invalid/rejected Turnstile token returns `403` and inserts `0` rows into `orders` |
| 7 | Verify server-side checkout rate limiting blocks repeated abuse | `PASS` | >10 checkouts per 10-min IP window blocked with `429 Too Many Requests` |
| 8 | Verify payment page copy data, QR save/open fallback, payment link, and WhatsApp link | `PASS` | Verified `payable_display`, `/r2-public/public-qr/demo-tng-qr.svg` (`200`), `tng_payment_link`, and `wa.me/60174846608` prefilled text |
| 9 | Submit *"Saya Dah Hantar Bukti"* -> Telegram notification path & `proof_submitted` | `PASS` | Status moves `pending_payment -> proof_submitted`, `customer_submitted_reference` stored separately, Telegram Bot API payload verified |
| 10 | Attempt download before merchant confirmation — denied | `PASS` | `GET /api/orders/:id/download/:assetId` returns `403` on both `pending_payment` and `proof_submitted` |
| 11 | Attempt access with wrong, missing, or tampered token — denied with neutral recovery | `PASS` | Missing/tampered/cross-order tokens return `403` with `neutral_recovery: true`, WhatsApp link, and zero leaked PII |
| 12 | Attempt direct public access to private R2 keys — denied | `PASS` | `/r2-public/products/...`, `/r2-public/backups/...`, and `..` traversal all return `403` |
| 13 | Confirm payment from mobile admin layout | `PASS` | Admin `confirm_paid` transitions order to `paid`, sets `paid_at` & 30-day `access_expires_at`, writes `audit_log` |
| 14 | Attempt duplicate `payment_reference` on another order — blocked | `PASS` | Reusing verified TNG reference across orders blocked with `409 Conflict` + D1 partial unique index |
| 15 | Download Full Color Edition and Low Ink Edition after confirmation | `PASS` | Authenticated streams return `200 application/pdf`, valid `%PDF-1.4` binaries, SHA-256 verified |
| 16 | PDF Range request works and does not consume multiple download allowances in one session | `PASS` | 4 consecutive `Range: bytes=...` requests return `206 Partial Content` and consume only `1` session in `download_sessions` |
| 17 | Exceed download limit, verify block, then reset from admin and download again | `PASS` | 11th session blocked (`403`); admin `reset_downloads` restores immediate `200` PDF access |
| 18 | Expire access, verify block, then extend from admin and download again | `PASS` | Past `access_expires_at` blocked (`403`); admin `extend_access` (+30d) restores `200` PDF access |
| 19 | Regenerate lost customer link and verify old link stops working | `PASS` | `regenerate_link` increments `token_generation`, revokes old `?t=` and old `HttpOnly` cookie (`403`), activates new link (`200`) |
| 20 | Mark order cancelled and verify downloads remain blocked | `PASS` | `cancel` sets status `cancelled`; PDF download returns `403` |
| 21 | Mark paid order refunded, record refund details, verify downloads stop & reports update | `PASS` | `record_refund` blocks downloads (`403`), inserts `refunds` row, and reduces `net_revenue_sen` in `/api/admin/reports` |
| 22 | Run scheduled expiry job: stale `pending_payment` -> `expired` without deleting `proof_submitted` | `PASS` | `worker.scheduled` expires stale `pending_payment`, preserves `proof_submitted`, and supports `expired -> paid_after_expiry -> paid` |
| 23 | Add a new product from mobile admin without code changes | `PASS` | `POST /api/admin/products` creates draft book in D1 dynamically |
| 24 | Upload Full Color PDF, Low Ink PDF, cover image, and sample preview (direct + multipart + R2 register) | `PASS` | Direct `<20 MiB` upload, 5 MiB chunked multipart upload (`init`/`part`/`complete`), and `register-existing` verified |
| 25 | Attempt to publish product missing either required edition — blocked | `PASS` | Publishing with only `full_color` blocked (`400`); succeeds (`200`) once `low_ink` is uploaded |
| 26 | Publish, unpublish, edit price, reorder products; historical order snapshots unchanged | `PASS` | Catalog updates & v2 PDF uploads leave prior `order_items.unit_price_sen` and v1 asset snapshots immutable |
| 27 | Verify reports in `Asia/Kuala_Lumpur` timezone across UTC midnight boundary | `PASS` | Order paid at `2026-11-29T17:30:00Z` (`2026-11-30 01:30 MYT`) counted accurately on `2026-11-30` MYT |
| 28 | Export CSVs and verify spreadsheet formula-injection sanitization | `PASS` | All 5 CSV exports prefix leading `=`, `+`, `-`, `@` payloads with `'` and match D1 figures |
| 29 | Verify admin routes reject unauthenticated, non-owner Access JWT, and missing CSRF requests | `PASS` | Unauthenticated (`401`), missing/bad `Cf-Access-Jwt-Assertion` when Access configured (`403`), and missing `X-CSRF-Token` (`403`) verified |
| 30 | Verify `Referrer-Policy` and `Cache-Control` headers on order and download routes | `PASS` | `Referrer-Policy: no-referrer`, `Cache-Control: no-store...`, `X-Robots-Tag: noindex, nofollow` verified |
| 31 | Verify zero third-party analytics/tracking and no prohibited external DB/sheet integrations | `PASS` | Scanned `package.json`, `index.html`, `src/`, `worker/`, and `dist/client/` — zero prohibited trackers or SaaS SDKs |
| 32 | Verify secrets are absent from git, client bundle, logs, and API responses | `PASS` | Scanned built client bundle & API payloads — zero secret values exposed |
| 33 | Run backup/export and restore verification into a fresh test D1/R2 target | `PASS` | Private R2 backup snapshot generated and restored into clean SQLite D1 + R2 instance with 100% row & SHA-256 parity |
| 34 | Run database/R2 reconciliation after simulated direct owner D1 edit | `PASS` | `POST /api/admin/reconcile` accurately flags missing `paid_at` timestamps and missing R2 keys without locking out owner |
| 35 | Verify automated builds and tests pass cleanly | `PASS` | `tsc --noEmit`, `vite build`, and `node --test` pass with exit code `0` |
| 36 | Verify all 8 required documentation files exist and match implementation | `PASS` | All 8 `docs/*.md` files + `README.md` verified non-empty and accurate |
| 37 | Verify GitHub working tree/ignore rules exclude build/secret artifacts | `PASS` | `.gitignore` verified; zero `.env`, `.dev.vars`, or secret files present |
| 38 | Verify Google Drive deliverable structure & manifest schema | `PASS` | Deliverable staging & `MANIFEST.json` checksum generator verified |
| 39 | Verify packaged source ZIP extracts and builds cleanly in an isolated directory | `PASS` | Packaged ZIP extracted into `/tmp` isolated workspace and passed `tsc --noEmit && vite build` |
| 40 | Live RM1 Touch 'n Go Merchant transaction end-to-end | `NOT TESTED` | **Owner Action Required**: Requires owner's live TNG Merchant QR & real RM1 eWallet payment during go-live (`docs/DEPLOYMENT.md` §4) |
