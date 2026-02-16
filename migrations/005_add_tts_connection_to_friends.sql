-- Migration: Add TTS connection ID to friends table
-- This allows friends to be associated with a specific TTS connection

-- Add tts_connection_id column to friends table
ALTER TABLE friends ADD COLUMN tts_connection_id INTEGER DEFAULT NULL;

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_friends_tts_connection ON friends(tts_connection_id);

-- Add foreign key constraint (SQLite doesn't enforce FK by default, but good for documentation)
-- Note: SQLite requires foreign keys to be enabled via PRAGMA foreign_keys = ON;
