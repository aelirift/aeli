-- Email Integration Tables
-- Migration 007

-- Email connections table (stores OAuth tokens)
CREATE TABLE IF NOT EXISTS email_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL UNIQUE,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    token_expiry INTEGER,
    email_address TEXT,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
    updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

-- Email polling configuration
CREATE TABLE IF NOT EXISTS email_polling_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1,
    interval_seconds INTEGER NOT NULL DEFAULT 60,
    last_checked INTEGER,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
    updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

-- Processed emails tracking
CREATE TABLE IF NOT EXISTS processed_emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    gmail_id TEXT NOT NULL,
    thread_id TEXT,
    subject TEXT,
    sender TEXT,
    sender_email TEXT,
    snippet TEXT,
    summary TEXT,
    processed_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
    action_taken TEXT DEFAULT 'none',
    raw_headers TEXT,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE,
    UNIQUE(friend_id, gmail_id)
);

-- Index for efficient querying
CREATE INDEX IF NOT EXISTS idx_processed_emails_friend_id ON processed_emails(friend_id);
CREATE INDEX IF NOT EXISTS idx_processed_emails_processed_at ON processed_emails(processed_at);
CREATE INDEX IF NOT EXISTS idx_email_polling_config_friend_id ON email_polling_config(friend_id);
