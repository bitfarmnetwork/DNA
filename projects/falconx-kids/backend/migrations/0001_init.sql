-- FalconX Kids — initial schema (Cloudflare D1 / SQLite)
-- Monetary values are stored as integer sen (MYR * 100). UTC epoch millis everywhere.

CREATE TABLE IF NOT EXISTS store_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  label_en TEXT,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS themes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  blurb TEXT,
  image TEXT,
  color TEXT,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  description TEXT DEFAULT '',
  age TEXT DEFAULT '',
  pages INTEGER DEFAULT 0,
  price_sen INTEGER NOT NULL,
  compare_price_sen INTEGER,
  year TEXT NOT NULL,
  theme TEXT NOT NULL,
  color TEXT DEFAULT 'purple',
  featured INTEGER DEFAULT 0,
  published INTEGER DEFAULT 0,
  demo INTEGER DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  cover_r2_key TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_products_published ON products(published, sort);

CREATE TABLE IF NOT EXISTS product_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  kind TEXT NOT NULL, -- 'pdf_color' | 'pdf_ink' | 'cover' | 'preview'
  r2_key TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  size_bytes INTEGER,
  content_type TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_assets ON product_assets(product_id, kind);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone_hash TEXT NOT NULL UNIQUE,
  phone_last4 TEXT,
  email TEXT,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,              -- FXK-XXXXXX
  status TEXT NOT NULL DEFAULT 'pending_payment',
  customer_id INTEGER REFERENCES customers(id),
  customer_name TEXT NOT NULL,      -- snapshot at checkout
  customer_phone TEXT NOT NULL,     -- snapshot (merchant needs full number for WhatsApp)
  customer_email TEXT,
  total_sen INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'MYR',
  access_token_hash TEXT NOT NULL UNIQUE,
  ip TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  paid_at INTEGER,
  download_access_until INTEGER,
  payment_confirmed_at INTEGER,
  reference TEXT UNIQUE,            -- verified TnG transaction reference (unique across orders)
  cancel_reason TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_slug TEXT NOT NULL,       -- snapshot
  title TEXT NOT NULL,              -- snapshot
  theme TEXT NOT NULL,              -- snapshot for reporting
  year TEXT NOT NULL,               -- snapshot for reporting
  unit_price_sen INTEGER NOT NULL,  -- snapshot
  qty INTEGER NOT NULL,
  line_total_sen INTEGER NOT NULL,
  download_until INTEGER NOT NULL,
  download_limit INTEGER NOT NULL,
  download_count_color INTEGER NOT NULL DEFAULT 0,
  download_count_ink INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_slug ON order_items(product_slug);

-- Immutable per-order snapshot of the exact PDF object keys purchased.
CREATE TABLE IF NOT EXISTS product_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  item_id INTEGER NOT NULL REFERENCES order_items(id),
  color_key TEXT NOT NULL,
  ink_key TEXT NOT NULL,
  cover_key TEXT
);
CREATE INDEX IF NOT EXISTS idx_product_versions_item ON product_versions(item_id);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);

-- Short-lived server-side map for checkout idempotency (retry-safe duplicate prevention)
CREATE TABLE IF NOT EXISTS checkout_idem (
  key_hash TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  access_token TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  submitted_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'whatsapp',
  reference TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_payment_evidence_order ON payment_evidence(order_id);

CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  amount_sen INTEGER NOT NULL,
  reason TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS download_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  product_slug TEXT NOT NULL,
  edition TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_download_logs_created ON download_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_download_logs_order ON download_logs(order_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'admin',
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  ok INTEGER NOT NULL,
  detail TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,          -- 'admin' | 'system' | 'customer'
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
