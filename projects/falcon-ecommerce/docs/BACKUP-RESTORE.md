# Backup, Disaster Recovery & Owner D1 Reconciliation — FalconX Commerce

## 1. Automated & On-Demand Private R2 Backups

FalconX Commerce writes verified JSON snapshots of all business tables and R2 PDF asset SHA-256 inventories to private R2 (`backups/YYYY-MM-DD/falconx-backup-<timestamp>.json`):

1. **Scheduled Weekly Cron**: Configured in `wrangler.toml` (`30 18 * * 0` UTC = **Monday 02:30 AM MYT**).
2. **On-Demand Admin Trigger**: `/admin` -> **Tetapan & Sandaran** -> **Jana Sandaran R2 Sekarang** (`POST /api/admin/backups/run`).
3. **Cloudflare D1 Native Time Travel**: D1 Free Plan automatically retains 7 days of point-in-time recovery history (`npx wrangler d1 time-travel info falcon-ecommerce-db`).

### Security of Backup Snapshots
- Stored under `backups/...` inside the private R2 bucket.
- Explicitly blocked from public access (`GET /r2-public/backups/...` returns `403 Forbidden`).
- Recorded in D1 `backup_runs` with byte size and SHA-256 checksum.

## 2. Step-by-Step Full Restore Procedure

### Option A: Point-in-Time D1 Restore (Last 7 Days)
```bash
# View restore bookmark for a timestamp before an accidental query
npx wrangler d1 time-travel info falcon-ecommerce-db --timestamp="2026-11-30T08:00:00Z"

# Restore D1 database to that exact bookmark
npx wrangler d1 time-travel restore falcon-ecommerce-db --bookmark="<BOOKMARK_ID>"
```

### Option B: Full Disaster Recovery into a Fresh D1 + R2 Target from Private Snapshot
1. Download the latest `backups/YYYY-MM-DD/falconx-backup-*.json` from private R2 via Wrangler:
   ```bash
   npx wrangler r2 object get falcon-ecommerce-assets/backups/2026-11-30/<filename>.json --file=./restore-snapshot.json
   ```
2. Provision or clear the target D1 database and apply `migrations/0001_init.sql`:
   ```bash
   npx wrangler d1 migrations apply falcon-ecommerce-db --remote
   ```
3. Restore all tables (`settings`, `products`, `product_assets`, `orders`, `order_items`, `refunds`, `audit_log`) in parent-first foreign-key order and verify SHA-256 checksums of all `products/<slug>/v<version>/*.pdf` objects in R2. (This exact end-to-end restore procedure is automatically executed and verified in **Mandatory Acceptance Test #33** inside `tests/acceptance.test.ts`.)

## 3. Direct Owner D1 Editing & Integrity Reconciliation

Per owner governance rules, the merchant retains unrestricted direct SQL access to Cloudflare D1. To prevent silent state drift after manual SQL edits:
- Run **Jalankan Semakan Integriti Sekarang** (`POST /api/admin/reconcile`) in `/admin` -> **Tetapan & Sandaran**.
- The reconciliation engine checks and reports:
  1. `paid` orders missing `paid_at` or `access_expires_at`
  2. Published products missing active `full_color` or `low_ink` PDF assets
  3. Orders whose `order_items` have orphaned or malformed `asset_snapshot_json`
  4. Active `product_assets` whose `r2_key` is missing from R2 or whose byte size mismatches D1
  5. Orders marked `refunded` without a corresponding row in `refunds`
