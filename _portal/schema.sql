-- D1 schema for the client portal (already applied to the garrett-client-portal database).
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT, role TEXT NOT NULL DEFAULT 'client', pw_hash TEXT, pw_salt TEXT, invite_hash TEXT, invite_expires INTEGER, last_login INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS users_invite ON users(invite_hash);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS deals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, side TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', property_address TEXT, price TEXT, contract_date TEXT, closing_date TEXT, note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS deals_user ON deals(user_id);
CREATE TABLE IF NOT EXISTS steps (id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, pos INTEGER NOT NULL, title TEXT NOT NULL, detail TEXT, client_todo TEXT, due_date TEXT, state TEXT NOT NULL DEFAULT 'upcoming');
CREATE INDEX IF NOT EXISTS steps_deal ON steps(deal_id, pos);
CREATE TABLE IF NOT EXISTS contacts (id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, pos INTEGER NOT NULL, role TEXT, name TEXT, company TEXT, phone TEXT, email TEXT);
CREATE INDEX IF NOT EXISTS contacts_deal ON contacts(deal_id, pos);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL);

-- Follow Up Boss sync (added Dec 2026)
ALTER TABLE deals ADD COLUMN fub_deal_id INTEGER;
ALTER TABLE deals ADD COLUMN fub_stage TEXT;
ALTER TABLE deals ADD COLUMN fub_synced_at INTEGER;
CREATE INDEX IF NOT EXISTS deals_fub ON deals(fub_deal_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
ALTER TABLE deals ADD COLUMN notify_client INTEGER NOT NULL DEFAULT 1;
