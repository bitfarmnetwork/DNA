# FalconX Commerce (`projects/falcon-ecommerce`)

Secure, mobile-first, all-Cloudflare e-commerce platform for Malaysian children's printable PDF activity books (**1 Purchase = Full Color Edition + Low Ink Home-Printing Edition**), built for an **RM0/month operating target** on Cloudflare Free Tiers without requiring a custom domain, payment gateway, email service, or external SaaS database.

## Key Capabilities

- **Dual-Edition Printable Book Storefront (`BM` default + `EN` toggle)**:
  - Interactive **Full Color vs. Low Ink** sample worksheet previewer, age & theme filters, multi-book shopping cart, printing & parent guidance, FAQ, PDPA privacy notice, and digital refund policy.
  - Honest pilot disclosure: `[DEMO]` sample item is explicitly badged so placeholder data is never mistaken for a live commercial release.
- **Manual Touch 'n Go Merchant Checkout & Protected Delivery**:
  - Turnstile anti-bot verification, D1 sliding-window IP rate limiting, and cryptographic `request_key` idempotency.
  - TNG Merchant QR display + Save QR + payment link + Android/iOS fallback steps + prefilled WhatsApp click-to-chat (`+60174846608`) + *"Saya Dah Hantar Bukti"* (`proof_submitted` + Telegram Bot alert).
  - High-entropy private order links (`/order/<order_id>?t=<status_token>`) exchanged into `HttpOnly` cookies with `Referrer-Policy: no-referrer`, `no-store`, and URL stripping.
  - Private R2 PDF streaming (`206 Partial Content` HTTP Range support + 10-minute `download_sessions` grouping, 30-day access window, 10 sessions/edition default).
- **Mobile-First Merchant Admin (`/admin`)**:
  - Protected by Cloudflare Zero Trust Access JWT (`Cf-Access-Jwt-Assertion` RS256 JWKS verification) + HMAC owner passphrase session + CSRF tokens.
  - Complete 8-state order lifecycle (`pending_payment`, `proof_submitted`, `needs_review`, `paid`, `paid_after_expiry`, `expired`, `cancelled`, `refunded`), unique verified `payment_reference` enforcement, link regeneration, download reset, access extension, and manual refund recording.
  - Zero-code catalog management from a phone: direct (`<20 MiB`) & chunked 5 MiB R2 multipart PDF uploads, existing R2 key registration, dual-edition publish guard, and immutable PDF versioning.
  - 100% D1-powered `Asia/Kuala_Lumpur` financial reporting, 5 formula-sanitized CSV exports, weekly private R2 backups, and direct-owner D1/R2 integrity reconciliation.

## Quick Start

```bash
cd projects/falcon-ecommerce
npm install
npm run build
npm test
npm run dev
```

## Documentation (`docs/`)

- [`docs/DECISIONS.md`](./docs/DECISIONS.md) — Architectural & security trade-offs
- [`docs/SECURITY.md`](./docs/SECURITY.md) — Threat model, token hashing, Access JWT, CSRF & incident response
- [`docs/SETUP.md`](./docs/SETUP.md) — Local dev & Cloudflare Workers/D1/R2/Turnstile/Access setup
- [`docs/MERCHANT-GUIDE-BM.md`](./docs/MERCHANT-GUIDE-BM.md) — Bahasa Malaysia daily mobile merchant handbook
- [`docs/BACKUP-RESTORE.md`](./docs/BACKUP-RESTORE.md) — Weekly private R2 backups, D1 Time Travel & disaster recovery
- [`docs/COSTS-AND-LIMITS.md`](./docs/COSTS-AND-LIMITS.md) — Late-2026 Cloudflare free-tier quotas & RM0 target disclosures
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) — Pilot deployment & Test #40 live RM1 TNG go-live checklist
- [`docs/TEST-RESULTS.md`](./docs/TEST-RESULTS.md) — Mandatory Acceptance Tests #1–#40 results ledger
