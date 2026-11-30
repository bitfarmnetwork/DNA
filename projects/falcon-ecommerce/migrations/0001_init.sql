-- ============================================================================
-- FalconX Commerce — Cloudflare D1 Initial Schema Migration (0001_init.sql)
-- Monetary unit : Integer sen (MYR 1.00 = 100 sen)
-- Timestamps    : ISO-8601 UTC strings (YYYY-MM-DDTHH:MM:SS.sssZ)
-- Reporting TZ  : Asia/Kuala_Lumpur (UTC+08:00) computed at query boundary
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Merchant & Platform Configuration (non-secret operational settings only)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('shop_name', 'FalconX Kids Malaysia'),
  ('whatsapp_number', '60174846608'),
  ('telegram_chat_id', ''),
  ('tng_payment_link', 'https://payment.tngdigital.com.my/sc/demo-placeholder-awaiting-owner'),
  ('tng_merchant_name', 'FALCONX EDU ENTERPRISE (DEMO PLACEHOLDER)'),
  ('tng_qr_image_key', 'public-qr/demo-tng-qr.svg'),
  ('order_expiry_hours', '24'),
  ('access_days', '30'),
  ('max_downloads_per_asset', '10'),
  ('unique_amount_suffix', 'disabled'),
  ('currency', 'MYR'),
  ('catalog_order_mode', 'sort_order_asc'),
  ('maintenance_mode', 'false');

-- 2. Products Catalog
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title_bm TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_bm TEXT NOT NULL,
  description_en TEXT NOT NULL,
  age_min INTEGER NOT NULL DEFAULT 5 CHECK (age_min >= 0),
  age_max INTEGER NOT NULL DEFAULT 12 CHECK (age_max >= age_min),
  theme TEXT NOT NULL DEFAULT 'stem',
  price_sen INTEGER NOT NULL CHECK (price_sen >= 0),
  compare_at_price_sen INTEGER CHECK (compare_at_price_sen IS NULL OR compare_at_price_sen >= price_sen),
  cover_image_key TEXT NOT NULL DEFAULT '',
  preview_image_keys TEXT NOT NULL DEFAULT '[]',
  learning_objectives TEXT NOT NULL DEFAULT '{"bm":[],"en":[]}',
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_products_published_sort
  ON products (published, sort_order ASC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_theme_age
  ON products (published, theme, age_min, age_max);

-- 3. Immutable Versioned Digital Editions in Private R2
CREATE TABLE IF NOT EXISTS product_assets (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  edition TEXT NOT NULL CHECK (edition IN ('full_color', 'low_ink', 'bonus')),
  label TEXT NOT NULL DEFAULT '',
  r2_key TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL CHECK (version >= 1),
  checksum TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_product_assets_product_active
  ON product_assets (product_id, edition, active, version DESC);

-- 4. Orders (Manual TNG Verification + Cryptographic Status Token Hash)
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  request_key TEXT NOT NULL UNIQUE,
  checkout_payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'pending_payment',
      'proof_submitted',
      'needs_review',
      'paid',
      'cancelled',
      'expired',
      'paid_after_expiry',
      'refunded'
    )
  ),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  total_sen INTEGER NOT NULL CHECK (total_sen >= 0),
  payable_sen INTEGER NOT NULL CHECK (payable_sen >= 0),
  payment_reference TEXT,
  customer_submitted_reference TEXT,
  proof_submitted_at TEXT,
  paid_at TEXT,
  expires_at TEXT NOT NULL,
  access_expires_at TEXT,
  customer_notified_at TEXT,
  status_token_hash TEXT NOT NULL,
  token_generation INTEGER NOT NULL DEFAULT 1 CHECK (token_generation >= 1),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Enforce database-level uniqueness for verified non-null payment references
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_verified_payment_reference
  ON orders (payment_reference)
  WHERE payment_reference IS NOT NULL AND TRIM(payment_reference) <> '';

CREATE INDEX IF NOT EXISTS idx_orders_status_created
  ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_paid_at
  ON orders (paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone
  ON orders (customer_phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_expires_at
  ON orders (status, expires_at);

-- 5. Order Items (Immutable Price & Asset Version Snapshots)
CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  title_snapshot TEXT NOT NULL,
  price_sen_snapshot INTEGER NOT NULL CHECK (price_sen_snapshot >= 0),
  asset_versions_snapshot TEXT NOT NULL,
  UNIQUE (order_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product
  ON order_items (product_id);

-- 6. Atomic Download-Session Reservations & Byte-Transfer Log
-- Bounded sessions allow HTTP Range requests & interrupted mobile retries without burning extra allowances.
CREATE TABLE IF NOT EXISTS download_sessions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  client_fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_download_sessions_order_asset
  ON download_sessions (order_id, asset_id, revoked);
CREATE INDEX IF NOT EXISTS idx_download_sessions_lookup
  ON download_sessions (order_id, asset_id, client_fingerprint, expires_at);

CREATE TABLE IF NOT EXISTS downloads (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  asset_id TEXT NOT NULL,
  download_session_id TEXT NOT NULL REFERENCES download_sessions(id) ON DELETE CASCADE,
  range_requested TEXT,
  bytes_served INTEGER NOT NULL DEFAULT 0,
  requested_at TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  user_agent_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_downloads_order_requested
  ON downloads (order_id, requested_at DESC);

-- 7. Refunds Ledger (Merchant-Processed Refunds)
CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  amount_sen INTEGER NOT NULL CHECK (amount_sen > 0),
  reason TEXT NOT NULL,
  reference TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  actor TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_refunds_order
  ON refunds (order_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_refunds_recorded_at
  ON refunds (recorded_at DESC);

-- 8. Immutable Audit Trail
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  order_id TEXT,
  before TEXT,
  after TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_log_at
  ON audit_log (at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_order
  ON audit_log (order_id, at DESC);

-- 9. Edge Rate Limiting Windows
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL DEFAULT 1,
  window_start TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires
  ON rate_limits (expires_at);

-- 10. Admin Authenticated Sessions, Multipart Uploads, Notification Failures & Backup Inventory
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL,
  auth_method TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS multipart_uploads (
  upload_id TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  product_id TEXT,
  edition TEXT,
  mime_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed', 'aborted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_failures (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  event_type TEXT NOT NULL,
  order_id TEXT,
  error_message TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0 CHECK (resolved IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backups_manifest (
  id TEXT PRIMARY KEY,
  backup_r2_key TEXT NOT NULL UNIQUE,
  inventory_r2_key TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  row_counts_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 11. Future Phase 2 Tables (Bundles) — Ready without destructive schema migration
CREATE TABLE IF NOT EXISTS bundles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title_bm TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_bm TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  price_sen INTEGER NOT NULL CHECK (price_sen >= 0),
  compare_at_price_sen INTEGER,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS bundle_items (
  bundle_id TEXT NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  PRIMARY KEY (bundle_id, product_id)
);
