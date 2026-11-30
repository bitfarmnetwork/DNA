# Pilot Deployment & Go-Live Checklist — FalconX Commerce

## 1. Pre-Deployment Build & Gate Verification

```bash
cd projects/falcon-ecommerce
npm ci
npm run build
npm test
```

Ensure all automated tests (`#1–#39`) pass before deploying.

## 2. Deploy to Cloudflare Workers (`*.workers.dev`)

```bash
cd projects/falcon-ecommerce
# Apply any new D1 migrations to remote database
npm run db:migrate:remote

# Build frontend SPA and deploy Worker + Static Assets + Cron Triggers
npm run deploy
```

Wrangler outputs your live pilot URL: `https://falcon-ecommerce.<your-subdomain>.workers.dev`.

## 3. Replacing Pilot `[DEMO]` Placeholders Before Public Sales

1. Sign in to `https://falcon-ecommerce.<your-subdomain>.workers.dev/admin`.
2. **Tetapan & Sandaran**:
   - Set **Nama Akaun TNG Merchant** to your exact registered Touch 'n Go Merchant name.
   - Upload your genuine **Touch 'n Go Merchant QR image** (and optional TNG payment link).
   - Confirm **Nombor WhatsApp Penjual** (`60174846608`).
3. **Produk & PDF**:
   - Click **Nyahaktif** (`published = 0`) on `[DEMO] Mission Mars` so the demo item is hidden from public shoppers.
   - Upload real **Full Color Edition** & **Low Ink Edition** PDFs + cover artwork for your launch titles and click **Terbitkan**.

## 4. Mandatory Acceptance Test #40 — Live RM1 Touch 'n Go Verification (Owner Action)

Before announcing the store publicly, complete Test #40 end-to-end on your mobile phone:
1. Temporarily set a test book's price to `100` sen (`RM1.00`) in `/admin`.
2. Open the storefront in an incognito mobile browser, add the book to cart, complete Turnstile, and place the order.
3. Scan your live TNG Merchant QR and pay **RM1.00** using a real Touch 'n Go eWallet account.
4. Tap **Hantar Bukti Pembayaran melalui WhatsApp** and **Saya Dah Hantar Bukti** (confirm Telegram alert arrives if configured).
5. Verify the RM1.00 credit appears inside your official **Touch 'n Go Merchant app**, then open `/admin`, enter the real TNG transaction reference, and tap **Sahkan Bayaran Diterima**.
6. On the customer phone, refresh the private order link and download both **Full Color** and **Low Ink** PDFs.
7. Restore the book's commercial price (or unpublish the RM1 test item) and record Test #40 as `PASS` in `docs/TEST-RESULTS.md`.

## 5. Rollback & Maintenance Procedures

- **Instant Storefront Pause**: Toggle **Mod Penyelenggaraan = Aktif** in `/admin` -> **Tetapan** (blocks new checkouts immediately while keeping existing paid customer downloads live).
- **Worker Code Rollback**: `npx wrangler rollback` reverts to the previous immutable Worker deployment in seconds.
