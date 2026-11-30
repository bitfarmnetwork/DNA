---
id: 2026-11-30-cloudflare-workers-r2-range-session-idempotency
title: Pair HMAC generation-1 checkout idempotency with 15-minute Range download sessions and Worker-level Access JWKS checks
domain: security
status: INBOX
source_mission: FALCON-COMMERCE-M001
date: 2026-11-30
evidence_path: projects/falcon-ecommerce/worker/checkout-delivery.ts
evidence_command: npm --prefix projects/falcon-ecommerce test
---

## Rule / Pattern

1. **Idempotent Checkout Without Plaintext Token Storage**: Derive generation-1 customer `status_token` via `HMAC-SHA256(ORDER_TOKEN_PEPPER, "v1:" + orderId + ":" + requestKey)` while storing only `SHA-256(status_token)` in D1 (`orders.status_token_hash`). Verify `checkout_payload_hash` before consuming single-use Turnstile tokens on network retries, and increment `token_generation >= 2` with fresh CSPRNG entropy whenever the merchant rotates a lost link.
2. **Range-Safe Private R2 Fulfilment**: Stream private R2 PDFs through the authenticated Worker (`206 Partial Content` `Range: bytes=start-end`) and count `download_sessions` (reusing an active 15-minute client session on `Range` chunks) rather than raw HTTP requests.
3. **Workers Static Assets Zero Trust Gate**: When `[assets]` is enabled on `*.workers.dev`, validate `Cf-Access-Jwt-Assertion` directly against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` in Worker code (`worker/admin.ts`) and reject missing assertions (`403`) whenever `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are configured.

## Why

- Mobile shoppers on flaky connections frequently double-tap or lose the initial `201` checkout response; storing plaintext tokens in D1 leaks access on DB dumps, whereas unrecoverable random tokens break legitimate retries.
- iOS Safari QuickLook and Android Chrome issue 4–20 `Range` requests per PDF open; counting raw HTTP requests falsely exhausts customer download limits immediately.
- Cloudflare Workers Static Assets does not automatically populate `ctx.access` on Worker routes, making explicit JWKS signature verification mandatory for non-bypassable Zero Trust admin protection.
- Kept in `memory/inbox/` (`status: INBOX`) per governance rule: high-impact security patterns require L4 human principal review before promotion to `memory/approved/`.

## Verification Evidence

- Verified by `projects/falcon-ecommerce/tests/acceptance.test.ts` (Mandatory Acceptance Tests #5, #6, #11, #12, #16, #17, #19, and #29).
