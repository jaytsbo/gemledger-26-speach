-- GemLedger-26 Cloud Sync & e-Invoice Inbox Schema (D1 / SQLite)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL,
  invoice_alias TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS magic_links (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_magic_links_email ON magic_links(email);
CREATE INDEX IF NOT EXISTS idx_magic_links_expires_at ON magic_links(expires_at);

CREATE TABLE IF NOT EXISTS encrypted_records (
  user_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  salt TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, record_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_encrypted_records_user_updated
  ON encrypted_records(user_id, updated_at);

CREATE TABLE IF NOT EXISTS invoice_inbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  invoice_no TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  amount REAL NOT NULL,
  items_json TEXT,
  raw_csv_line TEXT,
  imported_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, invoice_no),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invoice_inbox_user_pending
  ON invoice_inbox(user_id, imported_at, created_at);
