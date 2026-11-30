# Operating Costs, Free-Tier Quotas & Scaling Thresholds — FalconX Commerce

## Important Financial Disclosure

**RM0/month is an architectural operating target on Cloudflare's free tiers, NOT a guaranteed automatic spending cap.**
- Cloudflare permits commercial e-commerce storefronts on Workers Free, D1 Free, R2 Free, Turnstile Free, and Zero Trust Access Free under the Cloudflare Self-Serve Subscription Agreement.
- Activating Cloudflare R2 requires a payment method on file even though usage within the monthly free tier is billed at **$0.00 (RM0.00)**.
- Never activate Workers Paid, R2 over-quota storage, or third-party paid SaaS without explicit owner approval. Configure **Cloudflare Billing Usage Notifications** in your Cloudflare Dashboard as an early warning safeguard.

---

## Verified Cloudflare Free-Tier Quotas (Late 2026)

| Service | Free-Tier Quota | Hard Stop vs Overage Behavior | FalconX Commerce Per-Order Footprint |
|---|---|---|---|
| **Cloudflare Workers Free** | **100,000 requests / day** (resets 00:00 UTC); **10 ms CPU** / invocation; **128 MB** memory; **64 MiB** bundle | Returns HTTP Error 1027 past 100k dynamic Worker requests/day until 00:00 UTC | ~6–12 dynamic requests per customer purchase + download cycle -> supports **>3,000 orders/day** |
| **Workers Static Assets** | **20,000 files**, **25 MiB** max per static file | Included at $0 | Client bundle is 3 files (~332 KB uncompressed, ~99 KB gzip) |
| **Cloudflare D1 Free** | **500 MB** per DB (5 GB account); **5,000,000 rows read / day**; **100,000 rows written / day**; 7-day Time Travel; $0 egress | Hard-enforced daily row cap (resets 00:00 UTC) | Indexed queries (`idx_orders_*`, `idx_products_published_sort`) + `DB.batch()` keep checkout under ~12 rows written & ~25 rows read -> supports **>4,000 orders/day** |
| **Cloudflare R2 Free** | **10 GB-month** storage; **1,000,000 Class A** ops/month (writes/multipart); **10,000,000 Class B** ops/month (reads); **$0 egress** | Billed per additional GB ($0.015/GB-mo) or million ops if exceeded | Two 15 MB PDFs per book × 20 books = ~600 MB (~6% of 10 GB free quota), including immutable historical versions & weekly JSON backups |
| **Cron Triggers** | **5 Cron Triggers** per account | Included on Workers Free | Uses **2 triggers** (`*/15 * * * *` order expiry & `30 18 * * 0` weekly backup) |
| **Cloudflare Turnstile** | **Unlimited** siteverify validations (up to 20 widgets) | Free | 1 check per new checkout |
| **Cloudflare Zero Trust Access** | Up to **50 users** | Free | 1–2 merchant seats |
| **Telegram Bot API & WhatsApp `wa.me`** | Free | Rate-limited per chat (~30 msg/s) | 2 notifications per order (checkout + proof submitted) |

---

## When Should the Owner Consider Upgrading?

Stay on Free Tier (`RM0/month`) throughout pilot and early commercial growth until **any** of these sustained thresholds are approached:
1. **R2 Storage > 8.0 GB** (e.g., >250 high-resolution print PDF versions accumulated — prune obsolete unpublished draft uploads or archive old backup JSONs offline).
2. **Daily D1 Writes > 70,000 rows/day** or **Workers Requests > 70,000/day** (~2,000+ daily checkouts).
3. **Custom Domain (`falconx.my`)**: Optional upgrade when ready; simply add the domain to Cloudflare DNS (`RM40–RM60/year` MYNIC registrar cost) and attach a Worker Custom Domain route with zero application code changes.
