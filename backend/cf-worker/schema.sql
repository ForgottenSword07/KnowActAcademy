-- Cloudflare D1 schema for KnowAct Academy progress sync (Scheme A: D1 metadata + private R2 payloads)
-- Apply locally:  wrangler d1 execute zhixing-progress --local  --file=schema.sql
-- Apply remotely: wrangler d1 execute zhixing-progress --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS learners (
  token_hash TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS snapshots (
  token_hash TEXT PRIMARY KEY REFERENCES learners(token_hash) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS history (
  token_hash TEXT NOT NULL REFERENCES learners(token_hash) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (token_hash, version)
);
