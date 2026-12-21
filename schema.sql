CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'boarding',
  title TEXT NOT NULL,
  district TEXT NOT NULL,
  city TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_premium INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'approved',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_listings_order
ON listings (is_premium DESC, created_at DESC);
