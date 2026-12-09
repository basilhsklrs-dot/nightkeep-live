CREATE TABLE IF NOT EXISTS products (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT, wheel TEXT,
  retail_cents INTEGER NOT NULL, orient_url TEXT, active INTEGER NOT NULL DEFAULT 1, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS shops (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, city TEXT, site_url TEXT, listing_url TEXT,
  email TEXT, source TEXT, confidence TEXT, status TEXT NOT NULL DEFAULT 'pending',
  config_json TEXT, last_scan_at TEXT, last_scan_status TEXT, last_scan_note TEXT, created_at TEXT
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL DEFAULT 'eshop', shop_id INTEGER, merchant TEXT,
  url TEXT NOT NULL UNIQUE, title TEXT, price_cents INTEGER, in_stock INTEGER,
  product_code TEXT, match_status TEXT NOT NULL DEFAULT 'pending', match_score REAL, candidates TEXT,
  first_seen TEXT, last_seen TEXT, below_since TEXT, fixed_at TEXT, gone INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS listings_shop ON listings(shop_id);
CREATE INDEX IF NOT EXISTS listings_product ON listings(product_code);
CREATE TABLE IF NOT EXISTS price_history (
  listing_id INTEGER NOT NULL, day TEXT NOT NULL, price_cents INTEGER NOT NULL, PRIMARY KEY (listing_id, day)
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, started_at TEXT, finished_at TEXT, summary_json TEXT,
  kind TEXT NOT NULL DEFAULT 'all', target TEXT, label TEXT, status TEXT NOT NULL DEFAULT 'done',
  trigger TEXT NOT NULL DEFAULT 'schedule', requested_at TEXT, progress_json TEXT
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
